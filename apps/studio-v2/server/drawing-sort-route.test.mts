import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tomflixWithCatalog } from './__fixtures__/tomflix-catalog.mts';
import { sortDrawing } from './drawing-sort.mts';
import { drawingSortReplyOf } from './drawing-sort-route.mts';
import { pageDrawingsOf } from './page-drawings.mts';

const sketch = 'pages-catalog';

const withChange = (designRoot: string) => {
  const sketchDir = join(designRoot, 'tomflix', 'sketches', sketch);
  mkdirSync(sketchDir, { recursive: true });
  writeFileSync(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({ target: 'pages/catalog', status: 'in progress', change: { part: 'pages/catalog', notes: [] } }),
  );
  return sketchDir;
};

test('an unsorted drawing has destination null; a sorted one has its destination', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  const sketchDir = withChange(designRoot);
  const listed = await pageDrawingsOf(designRoot, 'tomflix', 'pages/catalog');
  assert.ok(listed);
  sortDrawing(sketchDir, listed.drawings, 'empty-phone', { kind: 'switch', switch: 'films', value: 0 });

  const reply = await drawingSortReplyOf(designRoot, 'tomflix', sketch);

  assert.equal(reply.part, 'pages/catalog');
  assert.equal(reply.source, 'legacy-board');
  assert.deepEqual(
    reply.rows.map(({ drawing, destination }) => [drawing.id, destination]),
    [
      ['start-phone', null],
      ['start-desktop', null],
      ['empty-phone', { kind: 'switch', switch: 'films', value: 0 }],
      ['empty-desktop', null],
      ['filter-phone', null],
      ['filter-desktop', null],
    ],
  );
});

test('the one base drawing of a page without switches or cases is the base case', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  mkdirSync(join(designRoot, 'tomflix', 'pages', 'catalog'), { recursive: true });
  writeFileSync(
    join(designRoot, 'tomflix', 'pages', 'catalog', 'direction.component.ts'),
    `export default class CatalogPage {}\n`,
  );
  withChange(designRoot);

  const reply = await drawingSortReplyOf(designRoot, 'tomflix', sketch);

  assert.equal(reply.source, 'base');
  assert.deepEqual(
    reply.rows.map(({ drawing, destination }) => [drawing.id, destination]),
    [['base', { kind: 'base' }]],
  );
});

test('a sketch that changes no merged part has no rows', async (t) => {
  const designRoot = tomflixWithCatalog(t);

  assert.deepEqual(await drawingSortReplyOf(designRoot, 'tomflix', 'pages-nowhere'), {
    product: 'tomflix',
    sketch: 'pages-nowhere',
    part: null,
    source: null,
    rows: [],
  });
});

const withSwitchesPage = (designRoot: string, partSwitches: string, direction: string) => {
  const partDir = join(designRoot, 'tomflix', 'pages', 'catalog');
  writeFileSync(join(partDir, 'direction.component.ts'), `export const switches = ${partSwitches} as const;\n`);
  const sketchDir = join(designRoot, 'tomflix', 'sketches', sketch);
  mkdirSync(join(sketchDir, 'a'), { recursive: true });
  writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), `export const switches = ${direction} as const;\n`);
  writeFileSync(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({
      target: 'pages/catalog',
      status: 'in progress',
      change: { part: 'pages/catalog', notes: [] },
      direction: { variant: 'a' },
    }),
  );
};

test('a switch combination the merged direction still explains is its own destination', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  withSwitchesPage(designRoot, '{ a: [1, 2] }', '{ a: [1, 2] }');

  const reply = await drawingSortReplyOf(designRoot, 'tomflix', sketch);

  assert.equal(reply.source, 'switches');
  assert.deepEqual(
    reply.rows.map(({ drawing, destination }) => [drawing.id, destination]),
    [
      ['a=1', { kind: 'own' }],
      ['a=2', { kind: 'own' }],
    ],
  );
});

test('only the combination whose switch value fell away stays unsorted', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  withSwitchesPage(designRoot, '{ a: [1, 2] }', '{ a: [1] }');

  const reply = await drawingSortReplyOf(designRoot, 'tomflix', sketch);

  assert.deepEqual(
    reply.rows.map(({ drawing, destination }) => [drawing.id, destination]),
    [
      ['a=1', { kind: 'own' }],
      ['a=2', null],
    ],
  );
});

test('a case whose id the merged direction lists in its cases.json is its own destination', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  const partDir = join(designRoot, 'tomflix', 'pages', 'catalog');
  writeFileSync(join(partDir, 'direction.component.ts'), 'export default class CatalogPage {}\n');
  writeFileSync(
    join(partDir, 'cases.json'),
    JSON.stringify([
      { id: 'one', row: 'r', column: 'rest', interaction: 'rest', theme: { surface: null, color: null }, inputs: {} },
      { id: 'two', row: 'r', column: 'rest', interaction: 'rest', theme: { surface: null, color: null }, inputs: {} },
    ]),
  );
  withChange(designRoot);
  const sketchDir = join(designRoot, 'tomflix', 'sketches', sketch);
  mkdirSync(join(sketchDir, 'a'), { recursive: true });
  writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'export default class CatalogPage {}\n');
  writeFileSync(
    join(sketchDir, 'a', 'cases.json'),
    JSON.stringify([
      { id: 'one', row: 'r', column: 'rest', interaction: 'rest', theme: { surface: null, color: null }, inputs: {} },
    ]),
  );
  writeFileSync(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({
      target: 'pages/catalog',
      status: 'in progress',
      change: { part: 'pages/catalog', notes: [] },
      direction: { variant: 'a' },
    }),
  );

  const reply = await drawingSortReplyOf(designRoot, 'tomflix', sketch);

  assert.equal(reply.source, 'cases');
  assert.deepEqual(
    reply.rows.map(({ drawing, destination }) => [drawing.id, destination]),
    [
      ['one', { kind: 'own' }],
      ['two', null],
    ],
  );
});

test('a direction that keeps the cases but adds a switch owns no case', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  const partDir = join(designRoot, 'tomflix', 'pages', 'catalog');
  const cases = JSON.stringify([
    { id: 'one', row: 'r', column: 'rest', interaction: 'rest', theme: { surface: null, color: null }, inputs: {} },
    { id: 'two', row: 'r', column: 'rest', interaction: 'rest', theme: { surface: null, color: null }, inputs: {} },
  ]);
  writeFileSync(join(partDir, 'direction.component.ts'), 'export default class CatalogPage {}\n');
  writeFileSync(join(partDir, 'cases.json'), cases);
  withChange(designRoot);
  const sketchDir = join(designRoot, 'tomflix', 'sketches', sketch);
  mkdirSync(join(sketchDir, 'a'), { recursive: true });
  writeFileSync(
    join(sketchDir, 'a', 'direction.component.ts'),
    "export const switches = { state: ['rest', 'loading'] } as const;\n",
  );
  writeFileSync(join(sketchDir, 'a', 'cases.json'), cases);
  writeFileSync(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({
      target: 'pages/catalog',
      status: 'in progress',
      change: { part: 'pages/catalog', notes: [] },
      direction: { variant: 'a' },
    }),
  );

  const reply = await drawingSortReplyOf(designRoot, 'tomflix', sketch);

  assert.deepEqual(
    reply.rows.map(({ drawing, destination }) => [drawing.id, destination]),
    [
      ['one', null],
      ['two', null],
    ],
  );
});

const withReadyChangeWithoutNote = (designRoot: string, directions: Record<string, string>) => {
  const partDir = join(designRoot, 'tomflix', 'pages', 'catalog');
  writeFileSync(join(partDir, 'direction.component.ts'), 'export const switches = { a: [1, 2] } as const;\n');
  const sketchDir = join(designRoot, 'tomflix', 'sketches', sketch);
  for (const [key, switches] of Object.entries(directions)) {
    mkdirSync(join(sketchDir, key), { recursive: true });
    writeFileSync(join(sketchDir, key, 'direction.component.ts'), `export const switches = ${switches} as const;\n`);
  }
  writeFileSync(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({ target: 'pages/catalog', status: 'ready', change: { part: 'pages/catalog', notes: [] } }),
  );
};

test('a ready change without a note or pick sorts what its one drawn direction still explains as own', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  withReadyChangeWithoutNote(designRoot, { a: '{ a: [1, 2] }' });

  const reply = await drawingSortReplyOf(designRoot, 'tomflix', sketch);

  assert.deepEqual(
    reply.rows.map(({ drawing, destination }) => [drawing.id, destination]),
    [
      ['a=1', { kind: 'own' }],
      ['a=2', { kind: 'own' }],
    ],
  );
});

test('without a merged direction a drawing is own only when every drawn direction of the last round explains it', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  withReadyChangeWithoutNote(designRoot, { a: '{ a: [1, 2] }', b: '{ a: [1] }' });

  const reply = await drawingSortReplyOf(designRoot, 'tomflix', sketch);

  assert.deepEqual(
    reply.rows.map(({ drawing, destination }) => [drawing.id, destination]),
    [
      ['a=1', { kind: 'own' }],
      ['a=2', null],
    ],
  );
});
