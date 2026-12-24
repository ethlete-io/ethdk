import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replacedCssOf } from './replaced-css.mjs';

const next = (css, html, more = {}) =>
  replacedCssOf({ css, html, section: 'kader', mark: 'studio-element-kader', ...more })
    .replace(/\s+/gu, ' ')
    .trim();

const CLUB =
  '<section class="kader" data-section="kader"><h1>Der Kader</h1><p>Mika</p></section><section class="termine" data-section="termine"><h2>Termine</h2></section>';

test('the look of the replaced section and of its old markup goes, its place stays', () => {
  const css =
    '.kader { margin-top: 8px; padding: 32px; background: gold; } .kader h1 { color: navy; } @media (max-width: 600px) { .kader { padding: 8px; } } .termine { padding: 16px; }';
  assert.equal(next(css, CLUB), '.kader { margin-top: 8px; } .termine { padding: 16px; }');
});

test('a rule another section uses stays there and leaves the replaced one out', () => {
  assert.equal(
    next('section { padding: 32px; } h1, h2 { color: navy; }', CLUB),
    'section:not(:where([studio-element-kader])) { padding: 32px; } h2 { color: navy; }',
  );
});

test('a rule only another page uses beside the replaced section stays', () => {
  const css = '.kader { background: gold; }';
  assert.equal(next(css, CLUB), ':where(.kader) {}');
  assert.equal(next(css, CLUB, { isUtility: (name) => name === 'flex' }), '');
  assert.equal(
    next(css, CLUB, { others: ['<div class="kader"></div>'] }),
    '.kader:not(:where([studio-element-kader])) { background: gold; }',
  );
});

test('css that does not touch the replaced section stays as it was written', () => {
  const css = '/* Termine */\n.termine   { padding: 16px }\n.spaeter { color: red }\n';
  assert.equal(replacedCssOf({ css, html: CLUB, section: 'kader', mark: 'studio-element-kader' }), css);
});
