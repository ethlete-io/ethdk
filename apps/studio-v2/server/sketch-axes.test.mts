import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  designRootOf,
  emptyDirectionSource,
  pickAxes,
  pickDirection,
  readJson,
  type SketchJson,
  sketchDirOf,
  writeFileMaking,
} from './sketch-actions.mts';
import { readDesign } from './sketch-store.mts';

const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));
const product = 'tomflix';
const sketch = 'components-film-card';
const write = writeFileMaking;

const scopedRound = (context: { after: (fn: () => void) => void }, extra: Partial<SketchJson> = {}) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sketch-axes-')));
  context.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);
  const dir = sketchDirOf(designRoot, product, sketch);
  const theme = { surface: null, color: null };
  const json: SketchJson = {
    target: 'components/film-card',
    status: 'in progress',
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } },
    mode: 'three-directions',
    change: { part: 'components/film-card', notes: ['N1'] },
    scope: {
      note: 'N1',
      caseId: 'tonal-focus',
      theme,
      forms: [
        { inputs: { variant: 'tonal' }, caseId: 'tonal-focus', theme },
        { inputs: { variant: 'filled' }, caseId: 'filled', theme },
      ],
      touches: ['interaction:focus-visible'],
    },
    ...extra,
  };

  write(join(dir, 'sketch.json'), JSON.stringify(json));
  for (const key of ['a', 'b', 'c'])
    write(join(dir, key, 'direction.component.ts'), emptyDirectionSource(`et-variant-axes-${key}`));

  return { project, designRoot, file: join(dir, 'sketch.json') };
};

test('a pick in a scoped rebuild round starts the work-out of that direction', (context) => {
  const { designRoot, file } = scopedRound(context);

  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write }), { ok: true });
  const json = readJson<SketchJson>(file);
  assert.equal(json.mode, 'work-out');
  assert.equal(json.direction?.variant, 'b');
});

test('the axes Tom picks for a scoped work-out are stored on the sketch and reach its summary', (context) => {
  const { project, designRoot, file } = scopedRound(context, {
    mode: 'work-out',
    direction: { variant: 'b', decidedAt: '2026-12-09T00:00:00.000Z' },
  });
  const axes = { rows: '@theme', columns: 'variant' };

  assert.deepEqual(pickAxes({ designRoot, product, sketch, ...axes, write }), { ok: true });
  assert.deepEqual(readJson<SketchJson>(file).axes, axes);
  const summary = readDesign(project).sketches.find((entry) => entry.product === product && entry.id === sketch);
  assert.deepEqual(summary?.axes, axes);
});

test('axes are refused before the work-out and for the same axis twice', (context) => {
  const { designRoot, file } = scopedRound(context);

  assert.equal(pickAxes({ designRoot, product, sketch, rows: 'variant', columns: '@theme', write }).ok, false);
  write(file, JSON.stringify({ ...readJson<SketchJson>(file), mode: 'work-out' }));
  assert.equal(pickAxes({ designRoot, product, sketch, rows: 'variant', columns: 'variant', write }).ok, false);
  assert.equal(readJson<SketchJson>(file).axes, undefined);
});

test('a page change in work-out accepts one axis', (context) => {
  const { designRoot, file } = scopedRound(context, {
    target: 'pages/home',
    change: { part: 'pages/home', notes: ['N1'] },
    scope: undefined,
    mode: 'work-out',
    direction: { variant: 'a', decidedAt: '2026-12-09T00:00:00.000Z' },
  });

  assert.deepEqual(pickAxes({ designRoot, product, sketch, rows: '@width', columns: '', write }), { ok: true });
  assert.deepEqual(readJson<SketchJson>(file).axes, { rows: '@width' });
  assert.equal(pickAxes({ designRoot, product, sketch, rows: '', columns: '', write }).ok, false);
});
