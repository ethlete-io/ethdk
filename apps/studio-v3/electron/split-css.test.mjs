import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encapsulateStyle } from '@angular/compiler';
import { compoundsOf, splitCssOf } from './split-css.mjs';

const BODY = `<input type="radio" id="an"><section class="kopf" data-b="kopf"><h2 class="titel">A</h2></section>
<section class="reihe" data-b="reihe"><h2 class="titel">B</h2>@for (one of x(); track $index) {<article class="karte" data-b="karte"><img class="bild"><p class="titel">C</p></article>}</section>`;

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

test('the look of a host goes only to its Baustein, what places it stays with the parent', () => {
  assert.deepEqual(
    split(
      '.reihe::before { left: 0 } .kopf + .reihe { color: red; margin-top: 1px; z-index: 2 } body > .kopf { padding: 3px } body { color: blue }',
    ),
    {
      page: '.kopf + .reihe { margin-top: 1px; z-index: 2 } body { color: blue }',
      reihe: ':host(.reihe)::before { left: 0 } .kopf + :host(.reihe) { color: red }',
      kopf: ':host(.kopf) { padding: 3px }',
    },
  );
});

test('a rule for the page root stays whole on the page', () => {
  for (const root of [
    ':root',
    'html',
    'body',
    ':root:has(.titel)',
    'body::before',
    ':where(:root)',
    ':is(html, :root)',
  ])
    assert.deepEqual(
      split(`${root} { --tint: red; color: var(--tint) }`, '<section class="reihe" data-b="reihe"></section>'),
      {
        page: `${root} { --tint: red; color: var(--tint) }`,
      },
    );
});

test('a rule for the tag of the page stays on the page, in products that share nothing', () => {
  const ferry = `<section class="plan" data-b="plan"><ol><li class="abfahrt" data-b="abfahrt"><b>7:10</b></li></ol></section>`;
  assert.deepEqual(
    split(':host { display: flow-root; padding-bottom: 5rem } .plan { display: grid } b { a: 1 }', ferry),
    {
      page: ':host { display: flow-root; padding-bottom: 5rem }',
      plan: ':host(.plan) { display: grid }',
      abfahrt: 'b { a: 1 }',
    },
  );
  const choir = `<main class="stimmen" data-b="stimmen"><p>Alt</p></main><aside class="probe" data-b="probe"><p>Di</p></aside>`;
  assert.deepEqual(
    split(
      '@media (width < 40rem) { :host { background: navy; color: white } } :host::before { a: 2 } p { a: 3 }',
      choir,
    ),
    {
      page: '@media (width < 40rem) { :host { background: navy; color: white } } :host::before { a: 2 }',
      stimmen: 'p { a: 3 }',
      probe: 'p { a: 3 }',
    },
  );
});

test('a rule below the tag of the page reaches the same elements in their sections, with the same weight', () => {
  const ferry = `<section class="plan" data-b="plan"><p class="zeile">7:10</p></section><p class="zeile">Kai</p>`;
  assert.deepEqual(
    split(':host > .zeile { a: 1 } :host > .plan { color: red; order: 1 } :host .zeile { a: 2 }', ferry),
    {
      page: ':host > .zeile { a: 1 } :host > .plan { order: 1 } :host .zeile { a: 2 }',
      plan: ':host(.plan:nth-child(n)) { color: red } :host .zeile { a: 2 }',
    },
  );
  const choir = `<main class="stimmen" data-b="stimmen"><div class="stimmen"><b>Alt</b></div></main>`;
  const css = split(':host .stimmen { color: navy } :host > main b { a: 1 } :host > .stimmen::before { a: 2 }', choir);
  assert.deepEqual(css, {
    page: '',
    stimmen:
      ':host .stimmen { color: navy } :host(.stimmen:nth-child(n)) { color: navy } :host(main:nth-child(n)) b { a: 1 } :host(.stimmen:nth-child(n))::before { a: 2 }',
  });
  const scoped = encapsulateStyle(css.stimmen, 'x').replaceAll(/\s+/gu, ' ');
  assert.match(scoped, /\.stimmen[^ {]*\[_nghost-x\][^ {]* \{ color: navy/u);
  assert.doesNotMatch(scoped, /\[_nghost-x\][^{,]* [^{,]*\[_nghost-x\]/u);
});

test('a rule for a host and for another element of the page keeps its look off the host', () => {
  const css = split(
    '.box { margin: 0; color: red; @media (width < 9px) { order: 1; top: 2px; gap: 0 } }',
    '<div class="box"></div><section class="box" data-b="a"></section>',
  );
  assert.deepEqual(css, {
    page: '.box { margin: 0; @media (width < 9px) { order: 1; top: 2px } } .box:not(:where([data-section])) { color: red; @media (width < 9px) { gap: 0 } }',
    a: ':host(.box) { color: red; @media (width < 9px) { gap: 0 } }',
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
