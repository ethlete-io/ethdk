import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  chooseSubSketchMode,
  designRootOf,
  emptyDirectionSource,
  pickDirection,
  readJson,
  type SketchJson,
  sketchDirOf,
  startRound,
  writeFileMaking,
} from './sketch-actions.mts';

const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));
const product = 'tomflix';
const sketch = 'pages-width-picks';
const write = writeFileMaking;

const pageSketch = (context: { after: (fn: () => void) => void }, presets?: Record<string, object>) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-width-picks-')));
  context.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);
  const dir = sketchDirOf(designRoot, product, sketch);
  const json: SketchJson = {
    target: 'pages/width-picks',
    status: 'in progress',
    brief: 'Die Startseite',
    rounds: [{ key: 'r1' }, { key: 'r2' }],
    variantInfo: {
      g: { round: 'r1' },
      h: { round: 'r1' },
      i: { round: 'r1' },
      j: { round: 'r2', from: 'g' },
      k: { round: 'r2', from: 'h' },
      l: { round: 'r2', from: 'i' },
    },
    picks: { r1: 'g' },
  };

  if (presets) write(join(designRoot, 'config.json'), JSON.stringify({ products: { [product]: { presets } } }));
  write(join(dir, 'sketch.json'), JSON.stringify(json));
  for (const key of ['g', 'h', 'i', 'j', 'k', 'l'])
    write(join(dir, key, 'direction.component.ts'), emptyDirectionSource(`et-variant-width-picks-${key}`));

  return { designRoot, file: join(dir, 'sketch.json') };
};

const pick = (designRoot: string, direction: string, width?: string) =>
  pickDirection({ designRoot, product, sketch, direction, ...(width ? { width } : {}), write });

test('a pick per width plus a note starts one direction that combines the picks', (context) => {
  const { designRoot, file } = pageSketch(context);

  assert.deepEqual(pick(designRoot, 'j', 'desktop'), { ok: true });
  assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Plakat im Hochformat', write }), {
    ok: false,
    reason: 'Erst für jede Breite eine Richtung wählen.',
  });
  assert.deepEqual(pick(designRoot, 'h', 'phone'), { ok: true });
  assert.equal(readJson<SketchJson>(file).direction, undefined);
  assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Plakat im Hochformat', write }), { ok: true });

  const json = readJson<SketchJson>(file);
  assert.deepEqual(json.rounds?.at(-1)?.key, 'r3');
  assert.deepEqual(
    Object.entries(json.variantInfo ?? {})
      .filter(([, info]) => info.round === 'r3')
      .map(([key, info]) => [key, info.from]),
    [['a', 'j']],
  );
  assert.deepEqual(json.roundRequest?.widths, { phone: 'h', desktop: 'j' });
  assert.equal(json.widthPicks, undefined);
});

test('a whole pick replaces the picks per width, and one width keeps the single pick', (context) => {
  const { designRoot, file } = pageSketch(context);

  assert.deepEqual(pick(designRoot, 'h', 'phone'), { ok: true });
  assert.deepEqual(pick(designRoot, 'k'), { ok: true });
  assert.equal(readJson<SketchJson>(file).widthPicks, undefined);
  assert.equal(readJson<SketchJson>(file).direction?.variant, 'k');

  const single = pageSketch(context, { desktop: { width: 1440, height: 900 } });
  assert.deepEqual(
    pickDirection({ designRoot: single.designRoot, product, sketch, direction: 'j', width: 'desktop', write }),
    {
      ok: false,
      reason: 'Nur eine Seite in mehreren Breiten wird je Breite gewählt.',
    },
  );
});

test('a worked-out page keeps its pick when a width of an old round is picked', (context) => {
  const { designRoot, file } = pageSketch(context);
  write(
    file,
    JSON.stringify({
      ...readJson<SketchJson>(file),
      direction: { variant: 'k', decidedAt: 'x' },
      mode: 'work-out',
      status: 'ready',
    }),
  );

  assert.deepEqual(pick(designRoot, 'h', 'phone'), {
    ok: false,
    reason: 'Die Seite wird ausgearbeitet; ihre Wahl bleibt stehen.',
  });
  assert.equal(readJson<SketchJson>(file).direction?.variant, 'k');
});

test('a combined page round accepts mode work-out', (context) => {
  const { designRoot, file } = pageSketch(context);
  const choose = (mode: string) => chooseSubSketchMode({ designRoot, product, sketch, mode, write });

  assert.deepEqual(choose('work-out'), { ok: false, reason: 'Dieser Sketch ist kein Teil und keine Änderung.' });
  assert.deepEqual(pick(designRoot, 'j', 'desktop'), { ok: true });
  assert.deepEqual(pick(designRoot, 'h', 'phone'), { ok: true });
  assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Plakat im Hochformat', write }), { ok: true });
  write(file, JSON.stringify({ ...readJson<SketchJson>(file), roundRequest: undefined }));
  assert.deepEqual(choose('three-directions'), {
    ok: false,
    reason: 'Eine kombinierte Runde wird ausgearbeitet, oder eine Notiz startet noch eine Runde.',
  });
  assert.deepEqual(choose('work-out'), { ok: true });

  const json = readJson<SketchJson>(file);
  assert.equal(json.mode, 'work-out');
  assert.equal(json.direction?.variant, 'a');
  assert.deepEqual(choose('work-out'), { ok: false, reason: 'Der Weg für diesen Sketch ist schon gewählt.' });
});

// B1314: Tom picked i in phone and desktop on the blog and nothing went on until he picked i as a whole.
test('the same direction of the last round in every width counts as its whole pick', (context) => {
  const { designRoot, file } = pageSketch(context);

  assert.deepEqual(pick(designRoot, 'k', 'phone'), { ok: true });
  assert.equal(readJson<SketchJson>(file).direction, undefined);
  assert.deepEqual(pick(designRoot, 'k', 'desktop'), { ok: true });
  assert.equal(readJson<SketchJson>(file).direction?.variant, 'k');
  assert.equal(readJson<SketchJson>(file).widthPicks, undefined);

  const older = pageSketch(context);
  assert.deepEqual(pick(older.designRoot, 'h', 'phone'), { ok: true });
  assert.deepEqual(pick(older.designRoot, 'h', 'desktop'), { ok: true });
  assert.equal(readJson<SketchJson>(older.file).direction, undefined);
  assert.deepEqual(readJson<SketchJson>(older.file).widthPicks, { phone: 'h', desktop: 'h' });
});
