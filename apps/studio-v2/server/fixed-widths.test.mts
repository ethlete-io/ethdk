import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixedWidthsOf } from './fixed-widths.mts';

const componentOf = (styles: string) =>
  [
    "import { Component } from '@angular/core';",
    '',
    '@Component({',
    "  selector: 'et-board',",
    '  template: `<div class="cards"></div>`,',
    '  styles: `',
    styles,
    '  `,',
    '})',
    'export default class DirectionComponent {}',
  ].join('\n');

const BOARD_AT_DESKTOP_WIDTH = componentOf(`    :host {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 14);
      width: 1120px;
      padding: calc(var(--et-spacing) * 14);
      background: var(--et-surface-background-solid);
    }
    .cards {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: calc(var(--et-spacing) * 6);
    }`);

test('a board fixed at a desktop width names its line, rule and width', () => {
  assert.deepEqual(fixedWidthsOf(BOARD_AT_DESKTOP_WIDTH, 390), [
    { line: 11, selector: ':host', declaration: 'width: 1120px', width: 1120 },
  ]);
});

test('a grid whose fixed columns add up wider than the phone is named', () => {
  const found = fixedWidthsOf(
    componentOf('    .cards { display: grid; grid-template-columns: 240px repeat(2, minmax(200px, 1fr)); }'),
    390,
  );

  assert.deepEqual(
    found.map(({ declaration, width }) => [declaration, width]),
    [['grid-template-columns: 240px repeat(2, minmax(200px, 1fr))', 640]],
  );
});

test('a min-width counts even when the rule caps its width by the space', () => {
  const found = fixedWidthsOf(componentOf('    .cards { min-width: 800px; max-width: 100%; }'), 390);

  assert.deepEqual(
    found.map(({ declaration }) => declaration),
    ['min-width: 800px'],
  );
});

for (const [name, styles] of [
  ['a width capped by the space', '    :host { display: block; width: 1120px; max-width: 100%; }'],
  ['a desktop width inside a container rule', '    @container (min-width: 900px) { .cards { width: 1120px; } }'],
  ['a desktop width inside a media rule', '    @media (min-width: 900px) { :host { min-width: 1120px; } }'],
  ['a track list inside a scroller', '    .scroller { overflow-x: auto; } .track { width: 1600px; }'],
  ['a wrapping grid', '    .cards { grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); }'],
  ['a phone frame on a board', '    .frame.mobile { width: 390px; }'],
  ['a full-bleed image', '    img { width: 100%; height: 420px; object-fit: cover; }'],
  ['a width in a comment', '    /* width: 1120px; */ :host { display: block; }'],
] as const)
  test(`${name} is no fixed width`, () => {
    assert.deepEqual(fixedWidthsOf(componentOf(styles), 390), []);
  });
