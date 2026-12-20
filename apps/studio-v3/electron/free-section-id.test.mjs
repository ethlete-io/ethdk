import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { freeSectionIdOf } from '../src/canvas/free-page-frame.ts';

test('a padded data-section id reads as the trimmed id the extraction gives its Baustein', () => {
  const { document } = new JSDOM(
    '<main><section data-section=" hero "><p>a</p></section><div data-section="  "></div><div></div></main>',
  ).window;
  const [hero, blank, plain] = document.querySelectorAll('main > *');

  assert.equal(freeSectionIdOf(hero), 'hero');
  assert.equal(freeSectionIdOf(blank), null);
  assert.equal(freeSectionIdOf(plain), null);
});
