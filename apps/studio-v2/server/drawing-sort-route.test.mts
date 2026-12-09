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
