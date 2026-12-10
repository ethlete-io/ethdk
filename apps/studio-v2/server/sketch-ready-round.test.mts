import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { type SketchJson, readJson, sketchDirOf, startRound, writeFileMaking } from './sketch-actions.mts';
import { markReady } from './sketch-ready.mts';

const fixture = (context: TestContext, json: SketchJson) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-ready-round-'));
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));

  const product = 'tomflix';
  const sketch = 'suchleiste';
  const directory = sketchDirOf(designRoot, product, sketch);
  const file = join(directory, 'sketch.json');

  for (const key of ['a', 'b', 'c']) {
    mkdirSync(join(directory, key), { recursive: true });
    writeFileSync(join(directory, key, 'direction.component.ts'), '@Component({ template: `<p>Suche</p>` })');
  }
  writeFileSync(file, JSON.stringify(json));

  const options = {
    designRoot,
    product,
    sketch,
    compileErrorOf: () => null,
    layoutOf: () => [],
    switchFailuresOf: () => [],
    typeErrorsOf: () => new Map<string, string>(),
    templateCheckOf: () => ({ errors: new Map<string, string[]>(), unusedImports: new Map<string, string[]>() }),
    themeVars: { defined: new Set<string>(), channels: new Set<string>() },
    write: writeFileSync,
  };

  return { file, options, designRoot, product, sketch };
};

test('ready refuses while a round is open and names addressed --round', (context) => {
  // Tom 09.12.: ready waits until the agent has acknowledged the open round with addressed --round.
  const { file, options } = fixture(context, {
    status: 'in progress',
    rounds: [{ key: '1' }, { key: '2' }],
    roundRequest: { requestedAt: '2026-12-09T10:00:00.000Z', comments: ['n1'] },
  });

  const result = markReady(options);

  assert.equal(result.ok, false);
  assert.match(!result.ok ? result.reason : '', /addressed --product tomflix --sketch suchleiste --round 2/);
  assert.equal(readJson<SketchJson>(file).status, 'in progress');
});

test('a round started while ready checks stays open and the sketch is not marked ready', (context) => {
  const { file, options, designRoot, product, sketch } = fixture(context, {
    status: 'in progress',
    target: 'components/suchleiste',
  });

  const result = markReady({
    ...options,
    typeErrorsOf: () => {
      const started = startRound({ designRoot, product, sketch, note: 'Größere Schrift', write: writeFileMaking });
      assert.deepEqual(started, { ok: true });
      return new Map<string, string>();
    },
  });
  const after = readJson<SketchJson>(file);

  assert.equal(result.ok, false);
  assert.notEqual(after.status, 'ready');
  assert.ok(after.roundRequest);
});

test('a pick made while ready checks is not flipped back to ready', (context) => {
  const { file, options } = fixture(context, { status: 'in progress' });
  const decidedAt = '2026-12-09T10:00:00.000Z';

  const result = markReady({
    ...options,
    typeErrorsOf: () => {
      const json = readJson<SketchJson>(file);
      writeFileSync(file, JSON.stringify({ ...json, mode: 'work-out', direction: { variant: 'b', decidedAt } }));
      return new Map<string, string>();
    },
  });
  const after = readJson<SketchJson>(file);

  assert.equal(result.ok, false);
  assert.notEqual(after.status, 'ready');
  assert.equal(after.mode, 'work-out');
});
