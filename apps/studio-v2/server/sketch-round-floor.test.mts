import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  designRootOf,
  emptyDirectionSource,
  notesDirOf,
  notesOf,
  readJson,
  type SketchJson,
  sketchDirOf,
  startRound,
  writeFileMaking,
  writeNote,
} from './sketch-actions.mts';

const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));
const product = 'tomflix';
const sketch = 'elements-round-floor';
const write = writeFileMaking;

const singleDirectionSketch = (context: { after: (fn: () => void) => void }) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-round-floor-')));
  context.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);
  const dir = sketchDirOf(designRoot, product, sketch);
  const json: SketchJson = {
    target: 'elements/round-floor',
    status: 'in progress',
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' } },
  };

  write(join(dir, 'sketch.json'), JSON.stringify(json));
  write(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource('et-variant-round-floor-a'));

  return { designRoot, dir };
};

test('a round note on a one-direction round starts three directions', (context) => {
  const { designRoot, dir } = singleDirectionSketch(context);

  assert.deepEqual(startRound({ designRoot, product, sketch, note: 'alle zu laut', write }), { ok: true });

  const json = readJson<SketchJson>(join(dir, 'sketch.json'));
  const added = Object.keys(json.variantInfo ?? {}).filter((key) => json.variantInfo?.[key]?.round === 'r2');

  assert.deepEqual(added.sort(), ['b', 'c', 'd']);
  assert.ok(added.every((key) => json.variantInfo?.[key]?.from === 'a'));
});

test('a direction note stays one to one', (context) => {
  const { designRoot, dir } = singleDirectionSketch(context);
  const on = { direction: 'a' };

  assert.deepEqual(writeNote({ designRoot, product, sketch, on, text: 'kleiner', write }), { ok: true });
  assert.deepEqual(startRound({ designRoot, product, sketch, write }), { ok: true });

  const json = readJson<SketchJson>(join(dir, 'sketch.json'));
  const added = Object.keys(json.variantInfo ?? {}).filter((key) => json.variantInfo?.[key]?.round === 'r2');

  assert.deepEqual(added, ['b']);
});

test('a round past the last free letter names the way out', (context) => {
  const { designRoot, dir } = singleDirectionSketch(context);
  const results = Array.from({ length: 9 }, (_, index) => {
    const result = startRound({ designRoot, product, sketch, note: `runde ${index + 2}`, write });
    const json = readJson<SketchJson>(join(dir, 'sketch.json'));

    write(join(dir, 'sketch.json'), JSON.stringify({ ...json, roundRequest: undefined }));
    for (const { id, note } of notesOf(designRoot, product)) {
      const addressed = { by: 'agent', reason: 'round', addressedAt: new Date().toISOString() };

      write(join(notesDirOf(designRoot, product), `${id}.json`), JSON.stringify({ ...note, addressed }));
    }

    return result;
  });

  assert.deepEqual(results.slice(0, 8), Array(8).fill({ ok: true }));
  assert.match(
    results[8]?.ok === false ? results[8].reason : '',
    /mergen; eine Notiz am gemergten Teil startet einen neuen Sketch/u,
  );
});
