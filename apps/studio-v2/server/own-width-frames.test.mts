import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ownWidthFramesOf } from './own-width-frames.mts';

const SITE_HEADER = readFileSync(
  new URL('./__fixtures__/site-header.direction.component.ts.txt', import.meta.url),
  'utf8',
);

const boardOf = (template: string, styles = '') =>
  [
    "import { Component } from '@angular/core';",
    '',
    "@Component({ selector: 'et-card', template: `<p>Karte</p>` })",
    'export class Card {}',
    '',
    '@Component({',
    "  selector: 'et-board',",
    `  template: \`${template}\`,`,
    '  imports: [Card],',
    `  styles: \`${styles}\`,`,
    '})',
    'export default class DirectionComponent {}',
  ].join('\n');

test('the merged site-header board draws the header in its own Desktop and Mobil frames', () => {
  assert.deepEqual(ownWidthFramesOf(SITE_HEADER), [
    {
      tag: 'et-site-header',
      copies: [
        { line: 168, label: 'Desktop', width: 1280 },
        { line: 170, label: 'Mobil', width: 390 },
      ],
    },
  ]);
});

test('two copies in frames of different fixed widths count without a label', () => {
  const source = boardOf(
    '<div class="wide"><et-card /></div><div class="narrow"><et-card /></div>',
    '.wide { width: 1200px; } .narrow { width: 360px; }',
  );

  assert.deepEqual(
    ownWidthFramesOf(source).map(({ tag, copies }) => [tag, copies.map(({ width }) => width)]),
    [['et-card', [1200, 360]]],
  );
});

test('a caption inside the frame or a pixel label names the width', () => {
  const source = boardOf(
    '<figure><figcaption>1280 px</figcaption><et-card /></figure>' +
      '<figure><figcaption>390 px</figcaption><et-card /></figure>',
  );

  assert.deepEqual(
    ownWidthFramesOf(source).flatMap(({ copies }) => copies.map(({ label }) => label)),
    ['1280 px', '390 px'],
  );
});

test('a list of items, a state gallery and one framed copy are no own widths', () => {
  const list = boardOf(
    '<ul class="grid"><li class="cell"><et-card /></li><li class="cell"><et-card /></li><li class="cell"><et-card /></li></ul>',
    '.cell { width: 240px; }',
  );
  const states = boardOf('<span>Ruhe</span><et-card /><span>Hover</span><et-card /><span>Fehler</span><et-card />');
  const single = boardOf('<span>Desktop</span><div class="frame"><et-card /></div>', '.frame { width: 1280px; }');
  const labelledItems = boardOf(
    '<h3>Smartphone-Reparatur mit Garantie</h3><et-card /><h3>Tablet-Display</h3><et-card />',
  );

  assert.deepEqual(
    [list, states, single, labelledItems].map((source) => ownWidthFramesOf(source)),
    [[], [], [], []],
  );
});
