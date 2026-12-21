import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encapsulateStyle } from '@angular/compiler';
import { compoundsOf, splitCssOf } from './split-css.mjs';

const BODY = `<input type="radio" id="an"><section class="kopf" data-b="kopf"><h2 class="titel">A</h2></section>
<section class="reihe" data-b="reihe"><h2 class="titel">B</h2><studio-repeat set="x"><article class="karte" data-b="karte"><img class="bild"><p class="titel">C</p></article></studio-repeat></section>`;

const split = (css, body = BODY) => {
  const { document } = new JSDOM(body).window;
  const hostOf = (element) => element.getAttribute('data-b');
  const ownerOf = (element) => element.parentElement?.closest('[data-b]')?.getAttribute('data-b') ?? null;

  return Object.fromEntries(
    [...splitCssOf(css, { document, ownerOf, hostOf })].map(([owner, text]) => [
      owner ?? 'page',
      text.replace(/\s+|(?<=\})(?=@)/gu, ' '),
    ]),
  );
};

test('compoundsOf keeps strings, brackets and pseudo arguments whole', () => {
  assert.deepEqual(compoundsOf('a[href="x > y"]:not(.b .c)>.d  + .e f'), [
    { combinator: '', text: 'a[href="x > y"]:not(.b .c)' },
    { combinator: '>', text: '.d' },
    { combinator: '+', text: '.e' },
    { combinator: ' ', text: 'f' },
  ]);
});

test('a rule goes to every owner of an element it matches, in the order of the page', () => {
  assert.deepEqual(split('.bild { a: 1 } .titel { a: 2 } .karte .titel { a: 3 }'), {
    page: '',
    kopf: '.titel { a: 2 }',
    reihe: '.titel { a: 2 }',
    karte: '.bild { a: 1 } .titel { a: 2 } :host(.karte) .titel { a: 3 }',
  });
});

test('a compound outside the Baustein stays before the host or becomes its context', () => {
  const css = split('.reihe .bild { a: 1 } #an:checked ~ .reihe .titel { a: 2 } .karte:hover > .bild { a: 3 }');
  assert.equal(
    css.karte,
    ':host-context(.reihe) .bild { a: 1 } :host-context(#an:checked ~ .reihe) .titel { a: 2 } :host(.karte:hover) > .bild { a: 3 }',
  );
  assert.equal(css.reihe, '#an:checked ~ :host(.reihe) .titel { a: 2 }');
});

test('the look of a host goes to its Baustein, its place among others stays with the parent', () => {
  assert.deepEqual(split('.reihe::before { a: 1 } .kopf + .reihe { a: 2 } body > .kopf { a: 3 } body { a: 4 }'), {
    page: '.reihe::before { a: 1 } .kopf + .reihe { a: 2 } body > .kopf { a: 3 } body { a: 4 }',
    reihe: ':host(.reihe)::before { a: 1 }',
    kopf: ':host(.kopf) { a: 3 }',
  });
});

test('media queries stay one group and each sheet that animates gets its keyframes', () => {
  const css = split(
    '@keyframes an { to { a: 1 } } @media (max-width: 600px) { .bild { animation: an 1s } .titel { a: 2 } }',
  );
  assert.equal(
    css.karte,
    '@media (max-width: 600px) { .bild { animation: an 1s } .titel { a: 2 } } @keyframes an { to { a: 1 } }',
  );
  assert.equal(css.page, '');
});

test('Angular scopes only the part of a crossing selector inside the Baustein', () => {
  const scoped = (css) =>
    encapsulateStyle(css)
      .replaceAll('_ngcontent-%COMP%', 'c')
      .replaceAll('_nghost-%COMP%', 'h')
      .replace(/\s+/gu, ' ')
      .trim();
  assert.equal(scoped('#an:checked ~ :host(.reihe) .titel {}'), '#an:checked ~ .reihe[h] .titel[c] {}');
  assert.equal(scoped(':host(.karte:hover) > .bild {}'), '.karte[h]:hover > .bild[c] {}');
  assert.equal(
    scoped(':host-context(#an:checked ~ .reihe) .titel {}'),
    '#an:checked ~ .reihe[h] .titel[c], #an:checked ~ .reihe [h] .titel[c] {}',
  );
});
