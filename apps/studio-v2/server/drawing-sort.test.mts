import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import {
  drawingsForSubPart,
  type DrawingSort,
  drawingSortFileOf,
  readDrawingSort,
  sortDrawing,
  sortedDrawingsOf,
  subPartsOf,
  withSwitchesExport,
} from './drawing-sort.mts';
import { type PageDrawing, pageDrawingsOf } from './page-drawings.mts';
import { tomflixWithCatalog } from './__fixtures__/tomflix-catalog.mts';

const catalog = async (designRoot: string) => {
  const listed = await pageDrawingsOf(designRoot, 'tomflix', 'pages/catalog');
  assert.ok(listed);
  return listed.drawings;
};
const changeSketchOf = (designRoot: string) => join(designRoot, 'tomflix', 'sketches', 'pages-catalog');

test('every drawing of the page starts unsorted and is listed', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  const drawings = await catalog(designRoot);

  const listed = sortedDrawingsOf(drawings, readDrawingSort(changeSketchOf(designRoot)));

  assert.equal(listed.length, 6);
  assert.ok(listed.every(({ destination }) => destination === null));
  assert.equal(existsSync(drawingSortFileOf(changeSketchOf(designRoot))), false);
});

test('a sorted drawing keeps its destination next to the change sketch; the rest stay unsorted', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  const drawings = await catalog(designRoot);
  const sketch = changeSketchOf(designRoot);

  sortDrawing(sketch, drawings, 'filter-phone', { kind: 'sub-part', part: 'elements/filter-bar' });
  sortDrawing(sketch, drawings, 'empty-phone', { kind: 'switch', switch: 'films', value: 0 });
  sortDrawing(sketch, drawings, 'filter-desktop', {
    kind: 'combination',
    of: [
      { kind: 'sub-part', part: 'elements/filter-bar' },
      { kind: 'switch', switch: 'filter', value: true },
    ],
  });

  const listed = sortedDrawingsOf(drawings, readDrawingSort(sketch));
  assert.deepEqual(
    listed.map(({ drawing, destination }) => [drawing.id, destination?.kind ?? 'unsorted']),
    [
      ['start-phone', 'unsorted'],
      ['start-desktop', 'unsorted'],
      ['empty-phone', 'switch'],
      ['empty-desktop', 'unsorted'],
      ['filter-phone', 'sub-part'],
      ['filter-desktop', 'combination'],
    ],
  );

  sortDrawing(sketch, drawings, 'empty-phone', null);
  assert.equal(readDrawingSort(sketch)['empty-phone'], undefined);
});

test('a bad destination or an unknown drawing is refused and nothing is written', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  const drawings = await catalog(designRoot);
  const sketch = changeSketchOf(designRoot);

  assert.throws(
    () => sortDrawing(sketch, drawings, 'start-phone', { kind: 'switch', switch: 'colour', value: 'red' }),
    /switch colour is no input of the page \(inputs: films, filter\)/u,
  );
  assert.throws(
    () => sortDrawing(sketch, drawings, 'start-phone', { kind: 'sub-part', part: 'filter-bar' }),
    /not a part name/u,
  );
  assert.throws(
    () =>
      sortDrawing(sketch, drawings, 'start-phone', { kind: 'combination', of: [{ kind: 'sub-part', part: 'a/b' }] }),
    /at least two/u,
  );
  assert.throws(
    () => sortDrawing(sketch, drawings, 'loading-phone', { kind: 'sub-part', part: 'elements/film-row' }),
    /no drawing loading-phone/u,
  );
  assert.equal(existsSync(drawingSortFileOf(sketch)), false);
});

test('a sub-part gets exactly its drawings with inputs; a combination keeps only the sub-part share', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  const drawings = await catalog(designRoot);
  const sketch = changeSketchOf(designRoot);
  sortDrawing(sketch, drawings, 'filter-phone', { kind: 'sub-part', part: 'elements/filter-bar' });
  sortDrawing(sketch, drawings, 'start-phone', { kind: 'sub-part', part: 'elements/film-row' });
  sortDrawing(sketch, drawings, 'empty-phone', { kind: 'switch', switch: 'films', value: 0 });
  sortDrawing(sketch, drawings, 'filter-desktop', {
    kind: 'combination',
    of: [
      { kind: 'switch', switch: 'filter', value: true },
      { kind: 'sub-part', part: 'elements/filter-bar' },
    ],
  });

  assert.deepEqual(drawingsForSubPart(drawings, readDrawingSort(sketch), 'elements/filter-bar'), [
    { id: 'filter-phone', width: 'phone', inputs: { films: 12, filter: true } },
    { id: 'filter-desktop', width: 'desktop', inputs: { films: 12 } },
  ]);
  assert.deepEqual(drawingsForSubPart(drawings, readDrawingSort(sketch), 'elements/header'), []);
});

test('an unsorted drawing never lands in a sub-part', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  const drawings = await catalog(designRoot);
  const sketch = changeSketchOf(designRoot);
  sortDrawing(sketch, drawings, 'start-phone', { kind: 'sub-part', part: 'elements/film-row' });

  const ids = drawingsForSubPart(drawings, readDrawingSort(sketch), 'elements/film-row').map(({ id }) => id);

  assert.deepEqual(ids, ['start-phone']);
  assert.equal(ids.includes('start-desktop'), false);
});

describe('sub-parts', () => {
  const drawing = (id: string, inputs: Record<string, unknown>): PageDrawing => ({
    id,
    label: id,
    inputs,
    width: null,
  });

  test('subPartsOf names each sub-part once, combination members included, with the switch values it draws', () => {
    const drawings = [
      drawing('filter-phone', { films: 12, filter: true }),
      drawing('filter-desktop', { films: 12, filter: false }),
      drawing('empty-phone', { films: 0, filter: true }),
      drawing('start-phone', { films: 12, filter: false }),
    ];
    const sort: DrawingSort = {
      'filter-phone': { kind: 'sub-part', part: 'components/filter-bar' },
      'filter-desktop': { kind: 'sub-part', part: 'components/filter-bar' },
      'empty-phone': {
        kind: 'combination',
        of: [
          { kind: 'sub-part', part: 'components/filter-bar' },
          { kind: 'switch', switch: 'films', value: 0 },
        ],
      },
      'start-phone': { kind: 'switch', switch: 'films', value: 12 },
    };

    assert.deepEqual(subPartsOf(sort, drawings), [
      { part: 'components/filter-bar', switches: { films: [12], filter: [true, false] } },
    ]);
    assert.deepEqual(subPartsOf(sort), [{ part: 'components/filter-bar', switches: {} }]);
  });

  test('withSwitchesExport replaces a declared switches literal and appends one otherwise', () => {
    const declared = 'export default class A {}\n\nexport const switches = { films: [0, 12] } as const;\n';

    assert.equal(
      withSwitchesExport(declared, { filter: [true] }),
      'export default class A {}\n\nexport const switches = {"filter":[true]} as const;\n',
    );
    assert.equal(
      withSwitchesExport('export default class A {}\n', { filter: [true] }),
      'export default class A {}\n\nexport const switches = {"filter":[true]} as const;\n',
    );
  });
});
