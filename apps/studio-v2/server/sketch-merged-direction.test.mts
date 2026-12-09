import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { mergedSdkFileOf } from './merged-parts.mts';
import {
  designRootOf,
  emptyDirectionSource,
  mergeSketch,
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

test('a scoped SDK merge updates board users and preserves package users byte for byte', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-scoped-merge-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const designRoot = designRootOf(join(root, 'sdk'));
  const consumer = { project: join(root, 'consumer'), product: 'tomflix' };
  const consumerRoot = designRootOf(consumer.project);
  const part = 'components/button';
  const sketch = 'components-button';
  const note = 'focus-note';
  const sketchDir = sketchDirOf(designRoot, 'sdk', sketch);
  const rebuilt = join(designRoot, 'sdk', 'rebuilds', note);
  const matrix = join(designRoot, 'sdk', part);
  const mergedDir = join(designRoot, 'sdk', 'merged-v2');
  const sdkImport = '@design-sdk/components/button';
  const hostDir = join(consumerRoot, 'tomflix', 'components', 'movie');
  const host = join(hostDir, 'direction.component.ts');
  const secondHost = join(consumerRoot, 'tomflix', 'components', 'poster');
  const packageHost = join(consumerRoot, 'tomflix', 'components', 'package-user', 'direction.component.ts');
  const unrelated = join(consumerRoot, 'tomflix', 'components', 'other', 'direction.component.ts');
  const hostSource = `import Button from '${sdkImport}';
@Component({ selector: 'et-movie', imports: [Button], template: '<article><et-button variant="tonal" /></article>' })
export default class Movie {}`;

  writeFileMaking(join(designRoot, 'sdk', 'merged.json'), JSON.stringify({ [part]: 'legacy', 'components/card': {} }));
  writeFileMaking(join(matrix, 'button.ts'), 'export const grid = {};');
  writeFileMaking(join(matrix, 'button.css'), '.legacy {}');
  writeFileMaking(join(rebuilt, 'revisions', '1', 'after', 'direction.component.ts'), drawnSource('rebuild'));
  writeFileMaking(join(designRoot, 'sdk', 'rebuilds', 'other-note', 'inventory.json'), '[]');
  writeFileMaking(
    join(mergedDir, part, 'direction.component.ts'),
    drawnSource('previous').replace('et-variant-merge-previous', 'et-button'),
  );
  writeFileMaking(join(mergedDir, part, 'cases.json'), '[{"id":"tonal-focus-visible"}]');
  writeFileMaking(
    join(consumerRoot, 'tomflix', 'merged.json'),
    '{"components/movie":{},"components/poster":{},"components/package-user":{},"components/other":{}}',
  );
  writeFileMaking(host, hostSource);
  writeFileMaking(
    packageHost,
    hostSource.replace(
      `import Button from '${sdkImport}';`,
      "import { ButtonComponent as Button } from '@ethlete/components';",
    ),
  );
  const packageSource = readFileSync(packageHost);
  const secondTemplate = '<section><et-button variant="filled"></et-button></section>';
  writeFileMaking(join(secondHost, 'poster.html'), secondTemplate);
  writeFileMaking(
    join(secondHost, 'direction.component.ts'),
    `import { default as Button } from '${sdkImport}';
@Component({ selector: 'et-poster', imports: [Button], templateUrl: './poster.html' })
export default class Poster {}`,
  );
  const unrelatedSource = hostSource.replace('import Button from', 'import type Button from');
  writeFileMaking(unrelated, unrelatedSource);
  writeFileMaking(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({
      ...workOutChange({ b: { round: 'r1' } }),
      target: part,
      change: { part, notes: [note] },
      status: 'ready',
      direction: { variant: 'b', decidedAt: '2026-12-09' },
      sdkFor: { ...consumer, part },
      scope: {
        note,
        caseId: 'tonal-focus-visible',
        consumer,
        forms: [],
        touches: [],
        theme: { surface: null, color: null },
      },
    } satisfies SketchJson),
  );
  const workedOut = `import { Component, input } from '@angular/core';
export const switches = { variant: ['filled', 'tonal'] } as const;
@Component({ selector: 'et-variant-merge-b', template: '<button [attr.data-variant]="variant()">Play</button>' })
export default class PlayButton { readonly variant = input('filled'); }
`;
  writeFileMaking(join(sketchDir, 'b', 'direction.component.ts'), workedOut);
  writeFileMaking(join(sketchDir, 'b', 'cases.json'), '[{"id":"tonal-focus-visible"}]');
  writeFileMaking(join(sketchDir, 'drawings.json'), '[]');

  assert.deepEqual(mergeSketch({ designRoot, product: 'sdk', sketch, isRed: () => false, write: writeFileMaking }), {
    ok: true,
  });

  assert.deepEqual(readdirSync(join(mergedDir, part)), ['direction.component.ts']);
  assert.equal(existsSync(matrix), false);
  assert.equal(existsSync(rebuilt), false);
  assert.equal(existsSync(sketchDir), false);
  assert.equal(existsSync(join(designRoot, 'sdk', 'rebuilds', 'other-note', 'inventory.json')), true);
  assert.deepEqual(readJson(join(designRoot, 'sdk', 'merged.json')), { 'components/card': {} });
  const entry = mergedSdkFileOf(mergedDir, sdkImport);
  assert.ok(entry);
  assert.equal(readFileSync(entry, 'utf8'), workedOut);
  // An SDK part merge updates board users immediately and leaves package users unchanged until the SDK publishes.
  assert.deepEqual(readFileSync(packageHost), packageSource);
  assert.equal(readFileSync(host, 'utf8'), hostSource.replace('<et-button ', '<et-variant-merge-b '));
  assert.equal(
    readFileSync(join(secondHost, 'poster.html'), 'utf8'),
    secondTemplate.replaceAll('et-button', 'et-variant-merge-b'),
  );
  assert.equal(readFileSync(unrelated, 'utf8'), unrelatedSource);
});
