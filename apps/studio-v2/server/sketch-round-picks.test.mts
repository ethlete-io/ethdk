import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  designRootOf,
  notesDirOf,
  notesOf,
  emptyDirectionSource,
  readJson,
  roundPicksOf,
  type SketchJson,
  sketchDirOf,
  startRound,
  writeFileMaking,
} from './sketch-actions.mts';
import { readDesign } from './sketch-store.mts';

const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));
const product = 'tomflix';
const sketch = 'elements-round-picks';
const write = writeFileMaking;

const pickedSketch = (context: { after: (fn: () => void) => void }, extra: Partial<SketchJson> = {}) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-round-picks-')));
  context.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);
  const dir = sketchDirOf(designRoot, product, sketch);
  const json: SketchJson = {
    target: 'elements/round-picks',
    status: 'in progress',
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } },
    direction: { variant: 'b', decidedAt: '2026-12-09T00:00:00.000Z' },
    ...extra,
  };

  write(join(dir, 'sketch.json'), JSON.stringify(json));
  for (const key of ['a', 'b', 'c'])
    write(join(dir, key, 'direction.component.ts'), emptyDirectionSource(`et-variant-round-picks-${key}`));

  return { designRoot, file: join(dir, 'sketch.json') };
};

test('a new round after a pick keeps the pick in its round', (context) => {
  const { designRoot, file } = pickedSketch(context);

  assert.deepEqual(startRound({ designRoot, product, sketch, note: 'alle zu laut', write }), { ok: true });

  const json = readJson<SketchJson>(file);
  assert.equal(json.direction, undefined);
  assert.deepEqual(roundPicksOf(json), { r1: 'b' });
});

test('a work-out round keeps b in round 1 and marks its copy in round 2', (context) => {
  const { designRoot, file } = pickedSketch(context, {
    mode: 'work-out',
    change: { part: 'elements/round-picks', notes: [] },
  });

  assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Etwas kleiner.', write }), { ok: true });

  const json = readJson<SketchJson>(file);
  assert.equal(json.direction?.variant, 'd');
  assert.deepEqual(roundPicksOf(json), { r1: 'b', r2: 'd' });
});

test('a round without a pick records none', (context) => {
  const { designRoot, file } = pickedSketch(context, { direction: undefined });

  assert.deepEqual(startRound({ designRoot, product, sketch, note: 'alle zu laut', write }), { ok: true });

  assert.deepEqual(roundPicksOf(readJson<SketchJson>(file)), {});
});

test('after a new round, round 1 still lists its addressed note and the open notes stay empty', (context) => {
  const { designRoot } = pickedSketch(context);
  const project = join(designRoot, '..', '..');

  assert.deepEqual(startRound({ designRoot, product, sketch, note: 'alle zu laut', write }), { ok: true });

  const [{ id, note }] = notesOf(designRoot, product) as [ReturnType<typeof notesOf>[number]];
  write(
    join(notesDirOf(designRoot, product), `${id}.json`),
    JSON.stringify({ ...note, addressed: { by: 'agent', reason: 'round', addressedAt: note.createdAt } }),
  );

  const summary = readDesign(project).sketches.find(({ id }) => id === sketch);
  assert.deepEqual(summary?.notes, []);
  assert.deepEqual(
    summary?.addressedNotes.map(({ text, round }) => [text, round]),
    [['alle zu laut', 'r1']],
  );
});

test('a direction note the agent addressed without a round stays listed at its direction, marked addressed', (context) => {
  const { designRoot } = pickedSketch(context);
  const project = join(designRoot, '..', '..');
  const createdAt = '2026-12-09T17:18:28.512Z';

  write(
    join(notesDirOf(designRoot, product), '20261209T171828Z-3b7d.json'),
    JSON.stringify({
      part: 'elements/round-picks',
      sketch: { target: 'elements/round-picks', variant: 'a', whole: true },
      text: 'in selected ist hover und active kaum zu sehen',
      createdAt,
      addressed: { by: 'agent', reason: 'note', addressedAt: '2026-12-09T17:18:47.851Z' },
    }),
  );

  const summary = readDesign(project).sketches.find(({ id }) => id === sketch);
  assert.deepEqual(summary?.notes, []);
  assert.deepEqual(
    summary?.addressedNotes.map(({ text, direction, addressed }) => [text, direction, addressed]),
    [['in selected ist hover und active kaum zu sehen', 'a', { by: 'agent', reason: 'note' }]],
  );
});
