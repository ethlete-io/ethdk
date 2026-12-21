import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { freeSectionIdOf, freeSectionsOf } from '../src/canvas/free-page-frame.ts';

test('a padded data-section id reads as the trimmed id the extraction gives its Baustein', () => {
  const { document } = new JSDOM(
    '<main><section data-section=" hero "><p>a</p></section><div data-section="  "></div><div></div></main>',
  ).window;
  const [hero, blank, plain] = document.querySelectorAll('main > *');

  assert.equal(freeSectionIdOf(hero), 'hero');
  assert.equal(freeSectionIdOf(blank), null);
  assert.equal(freeSectionIdOf(plain), null);
});

test('the section reader takes a rendered frame as it takes a source: order, names, device flags and the German refusals', () => {
  const frame = new JSDOM(
    '<div data-free-body><header data-section="kopf" data-name="Kopf"></header><!--bindings--><section data-section="reihe-2" data-only="phone"><p data-section="innen"></p></section></div>',
  ).window.document.querySelector('[data-free-body]');

  assert.deepEqual(freeSectionsOf(frame), {
    error: null,
    sections: [
      { id: 'kopf', name: 'Kopf' },
      { id: 'reihe-2', name: 'reihe-2', only: 'phone' },
    ],
  });
  const refusalOf = (html) => freeSectionsOf(new JSDOM(html).window.document).error;
  assert.match(refusalOf('<main></main>'), /Kein Teil der Seite/u);
  assert.match(refusalOf('<p data-section="A b"></p>'), /keine id/u);
  assert.match(refusalOf('<p data-section="a"></p><p data-section="a"></p>'), /steht mehrmals/u);
  assert.match(refusalOf('<p data-section="a" data-only="tablet"></p>'), /data-only="tablet" gibt es nicht/u);
});
