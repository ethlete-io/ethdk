import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readFileSync, writeFileSync } from 'node:fs';
import {
  emptyDirectionSource,
  mergedDirectionOf,
  readJson,
  type SketchJson,
  sketchDirOf,
  startRound,
  writeFileMaking,
} from './sketch-actions.mts';

const drawnSource = (key: string) =>
  emptyDirectionSource(`et-variant-merge-${key}`).replace('template: ``', `template: \`<p>${key}</p>\``);

const sketchWith = (
  context: { after: (fn: () => void) => void },
  json: SketchJson,
  directions: Record<string, 'drawn' | 'empty'>,
) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-merged-direction-')));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [key, state] of Object.entries(directions))
    writeFileMaking(
      join(dir, key, 'direction.component.ts'),
      state === 'drawn' ? drawnSource(key) : emptyDirectionSource(`et-variant-merge-${key}`),
    );

  return dir;
};

const workOutChange = (variantInfo: SketchJson['variantInfo'], rounds = [{ key: 'r1' }]): SketchJson => ({
  target: 'elements/button',
  mode: 'work-out',
  change: { part: 'elements/button', notes: [] },
  rounds,
  variantInfo,
});

test('a work-out round with three drawn directions and no pick merges nothing', (t) => {
  const json = workOutChange({ a: { round: 'r1' }, b: { round: 'r2' }, c: { round: 'r2' }, d: { round: 'r2' } }, [
    { key: 'r1' },
    { key: 'r2' },
  ]);
  const dir = sketchWith(t, json, { a: 'drawn', b: 'drawn', c: 'drawn', d: 'drawn' });

  assert.equal(mergedDirectionOf(dir, json), undefined);
});

test('a work-out round merges its one drawn direction, also when it is not the first key', (t) => {
  const json = workOutChange({ a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } });
  const dir = sketchWith(t, json, { a: 'empty', b: 'drawn', c: 'empty' });

  assert.equal(mergedDirectionOf(dir, json), 'b');
});

test('a work-out round with no drawn direction merges nothing', (t) => {
  const json = workOutChange({ a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } });
  const dir = sketchWith(t, json, { a: 'empty', b: 'empty', c: 'empty' });

  assert.equal(mergedDirectionOf(dir, json), undefined);
});

test("a worked-out sub-sketch's first round merges a, never the folded b and c", (t) => {
  const json: SketchJson = {
    target: 'elements/play-button',
    mode: 'work-out',
    parent: { sketch: 'components-filmdetail-kopf', direction: 'a' },
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } },
  };
  const dir = sketchWith(t, json, { a: 'drawn', b: 'drawn', c: 'drawn' });

  assert.equal(mergedDirectionOf(dir, json), 'a');
});

test('a worked-out change round merges the one direction drawn after the round copy, not its unchanged copies', (t) => {
  const designRoot = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-merged-round-')));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const sketchDir = sketchDirOf(designRoot, 'tomflix', 'elements-button');
  writeFileMaking(
    join(sketchDir, 'sketch.json'),
    JSON.stringify(workOutChange({ a: { round: 'r1' } }, [{ key: 'r1' }])),
  );
  writeFileMaking(join(sketchDir, 'a', 'direction.component.ts'), drawnSource('a'));

  const round = startRound({
    designRoot,
    product: 'tomflix',
    sketch: 'elements-button',
    note: 'runder',
    write: writeFileMaking,
  });
  assert.deepEqual(round, { ok: true });
  const bFile = join(sketchDir, 'b', 'direction.component.ts');
  writeFileSync(bFile, readFileSync(bFile, 'utf8').replace('<p>a</p>', '<p>b worked out</p>'));
  const json = readJson<SketchJson>(join(sketchDir, 'sketch.json'));

  assert.deepEqual(
    Object.keys(json.variantInfo ?? {}).filter((key) => json.variantInfo?.[key]?.round === 'r2'),
    ['b', 'c', 'd'],
  );
  assert.equal(mergedDirectionOf(sketchDir, json), 'b');
});

test("a work-out round judges a direction by its board's template, in any literal form", (t) => {
  const json = workOutChange({ a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } });
  const dir = sketchWith(t, json, { a: 'empty', b: 'drawn', c: 'empty' });
  const piece = "@Component({ selector: 'et-merge-piece', template: `` })\nexport class MergePiece {}\n\n";
  writeFileMaking(join(dir, 'b', 'direction.component.ts'), piece + drawnSource('b'));
  writeFileMaking(
    join(dir, 'c', 'direction.component.ts'),
    emptyDirectionSource('et-variant-merge-c').replace('template: ``', "template: ''"),
  );

  assert.equal(mergedDirectionOf(dir, json), 'b');
});
