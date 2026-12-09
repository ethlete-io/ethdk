import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { type DrawingSort, subPartsOf, withSwitchesExport } from './drawing-sort.mts';
import type { PageDrawing } from './page-drawings.mts';
import {
  emptyDirectionSource,
  parentLookOf,
  type SketchJson,
  sketchDirOf,
  writeFileMaking,
} from './sketch-actions.mts';

const product = 'tomflix';
const sketch = 'pages-catalog';

const pageChange = (t: { after: (fn: () => void) => void }, json: SketchJson) => {
  const designRoot = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sub-part-states-')));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const dir = sketchDirOf(designRoot, product, sketch);
  writeFileMaking(
    join(dir, 'a', 'direction.component.ts'),
    emptyDirectionSource('et-catalog-a').replace('template: ``', 'template: `<main>Katalog</main>`'),
  );
  writeFileSync(join(dir, 'sketch.json'), JSON.stringify(json));
  return designRoot;
};

const workOutChange: SketchJson = {
  target: 'pages/catalog',
  mode: 'work-out',
  change: { part: 'pages/catalog', notes: [] },
  rounds: [{ key: 'r1' }],
  variantInfo: { a: { round: 'r1' } },
};

test('a page change Tom let work out without a pick is a parent look with direction a', (t) => {
  const designRoot = pageChange(t, workOutChange);

  assert.equal(parentLookOf(designRoot, product, sketch)?.direction, 'a');
});

test('a page change still in the mode choice is no parent look', (t) => {
  const designRoot = pageChange(t, { ...workOutChange, mode: undefined });

  assert.equal(parentLookOf(designRoot, product, sketch), null);
});

const drawing = (id: string, inputs: Record<string, unknown>): PageDrawing => ({ id, label: id, inputs, width: null });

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
