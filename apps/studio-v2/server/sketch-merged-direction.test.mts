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

test('a sub-sketch with no mode yet merges its one drawn direction a', (t) => {
  const json: SketchJson = {
    target: 'components/contact-channels',
    parent: { sketch: 'pages-kontakt', direction: 'c' },
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' } },
  };
  const dir = sketchWith(t, json, { a: 'drawn' });

  assert.equal(mergedDirectionOf(dir, json), 'a');
});

test('a change with no mode yet merges its one drawn direction a', (t) => {
  const json: SketchJson = {
    target: 'foundations/icons',
    change: { part: 'foundations/icons', notes: [] },
    status: 'ready',
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' } },
  };
  const dir = sketchWith(t, json, { a: 'drawn' });

  assert.equal(mergedDirectionOf(dir, json), 'a');
});

test('a worked-out change round with several new directions goes back to a pick and merges nothing before it', (t) => {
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
  // Tom 09.12.: a round that brings several directions on a worked-out change lets the user pick again.
  assert.equal(json.mode, 'three-directions');
  assert.equal(mergedDirectionOf(sketchDir, json), undefined);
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

test('a scoped SDK merge keeps the board tag, so board and package users stay byte for byte', (t) => {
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
  assert.equal(readFileSync(entry, 'utf8'), workedOut.replace('et-variant-merge-b', 'et-button'));
  assert.deepEqual(readFileSync(packageHost), packageSource);
  assert.equal(readFileSync(host, 'utf8'), hostSource);
  assert.equal(readFileSync(join(secondHost, 'poster.html'), 'utf8'), secondTemplate);
  assert.equal(readFileSync(unrelated, 'utf8'), unrelatedSource);
});

test("a merged part's board gets the fixed part tag, and the open parent and merged users name it", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-part-tag-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const designRoot = designRootOf(root);
  const parentDir = sketchDirOf(designRoot, 'tomflix', 'components-catalog-bar');
  const childDir = sketchDirOf(designRoot, 'tomflix', 'elements-search-capsule');
  const user = join(designRoot, 'tomflix', 'pages', 'home', 'direction.component.ts');
  const hostOf = (tag: string) => `import { Component } from '@angular/core';
import SearchCapsule from '@design/elements/search-capsule';
@Component({ selector: 'et-host', imports: [SearchCapsule], template: '<header><${tag}></${tag}></header>' })
export default class Host {}
`;
  const childTag = 'et-variant-tomflix-elements-search-capsule-a';

  writeFileMaking(join(parentDir, 'sketch.json'), JSON.stringify({ target: 'components/catalog-bar', createdAt: '1' }));
  writeFileMaking(join(parentDir, 'a', 'direction.component.ts'), hostOf(childTag));
  writeFileMaking(join(designRoot, 'tomflix', 'merged.json'), '{"pages/home":{}}');
  writeFileMaking(user, hostOf('et-variant-tomflix-elements-search-capsule-b'));
  writeFileMaking(
    join(childDir, 'sketch.json'),
    JSON.stringify({
      target: 'elements/search-capsule',
      createdAt: '2',
      parent: { sketch: 'components-catalog-bar', direction: 'a' },
      mode: 'work-out',
      status: 'ready',
      rounds: [{ key: 'r1' }],
      direction: { variant: 'a', decidedAt: '2026-12-09' },
    } satisfies SketchJson),
  );
  for (const key of ['a', 'b'])
    writeFileMaking(
      join(childDir, key, 'direction.component.ts'),
      emptyDirectionSource(`et-variant-tomflix-elements-search-capsule-${key}`).replace(
        'template: ``',
        'template: `<span>Suche</span>`',
      ),
    );

  assert.deepEqual(
    mergeSketch({
      designRoot,
      product: 'tomflix',
      sketch: 'elements-search-capsule',
      isRed: () => false,
      write: writeFileMaking,
    }),
    { ok: true },
  );

  const fixed = 'et-tomflix-search-capsule-board';
  const merged = readFileSync(
    join(designRoot, 'tomflix', 'elements', 'search-capsule', 'direction.component.ts'),
    'utf8',
  );
  assert.match(merged, new RegExp(`selector: '${fixed}'`, 'u'));
  assert.doesNotMatch(merged, /et-variant-/u);
  assert.equal(readFileSync(join(parentDir, 'a', 'direction.component.ts'), 'utf8'), hostOf(fixed));
  assert.equal(readFileSync(user, 'utf8'), hostOf(fixed));
});

test('an SDK part keeps one fixed board tag across merges, and the SDK users name it', (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sdk-part-tag-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const designRoot = designRootOf(join(root, 'sdk'));
  const consumer = { project: join(root, 'consumer'), product: 'tomflix' };
  const part = 'components/button';
  const sketch = 'components-button';
  const sdkImport = '@design-sdk/components/button';
  const fixed = 'et-sdk-button-board';
  const mergedEntry = join(designRoot, 'sdk', 'merged-v2', part, 'direction.component.ts');
  const user = join(designRoot, 'sdk', 'components', 'toolbar', 'direction.component.ts');
  const otherDir = sketchDirOf(designRoot, 'sdk', 'components-card');
  const otherDirection = join(otherDir, 'a', 'direction.component.ts');
  const hostOf = (tag: string) => `import Button from '${sdkImport}';
@Component({ selector: 'et-toolbar', imports: [Button], template: '<nav><${tag}></${tag}></nav>' })
export default class Toolbar {}
`;
  const merge = (key: string) => {
    writeFileMaking(
      join(sketchDirOf(designRoot, 'sdk', sketch), 'sketch.json'),
      JSON.stringify({
        ...workOutChange({ [key]: { round: 'r1' } }),
        target: part,
        change: { part, notes: [] },
        status: 'ready',
        direction: { variant: key, decidedAt: '2026-12-09' },
        sdkFor: { ...consumer, part },
      } satisfies SketchJson),
    );
    writeFileMaking(
      join(sketchDirOf(designRoot, 'sdk', sketch), key, 'direction.component.ts'),
      emptyDirectionSource(`et-variant-sdk-components-button-${key}`).replace('template: ``', '[x]'),
    );

    return mergeSketch({ designRoot, product: 'sdk', sketch, isRed: () => false, write: writeFileMaking });
  };

  writeFileMaking(join(designRoot, 'sdk', 'merged.json'), '{"components/toolbar":{}}');
  writeFileMaking(user, hostOf('et-variant-sdk-components-button-b'));
  writeFileMaking(
    join(otherDir, 'sketch.json'),
    JSON.stringify({ target: 'components/card', createdAt: '1' } satisfies SketchJson),
  );
  writeFileMaking(otherDirection, hostOf('et-variant-sdk-components-button-b'));

  assert.deepEqual(merge('b'), { ok: true });
  assert.match(readFileSync(mergedEntry, 'utf8'), new RegExp(`selector: '${fixed}'`, 'u'));
  assert.doesNotMatch(readFileSync(mergedEntry, 'utf8'), /et-variant-/u);
  assert.equal(readFileSync(user, 'utf8'), hostOf(fixed));
  assert.equal(readFileSync(otherDirection, 'utf8'), hostOf(fixed));

  writeFileMaking(user, hostOf('et-variant-sdk-components-button-c'));

  assert.deepEqual(merge('c'), { ok: true });
  assert.match(readFileSync(mergedEntry, 'utf8'), new RegExp(`selector: '${fixed}'`, 'u'));
  assert.equal(readFileSync(user, 'utf8'), hostOf(fixed));
});

test('a new part still in progress refuses the merge though a direction is picked', (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-merge-not-ready-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const designRoot = designRootOf(root);
  const sketchDir = sketchDirOf(designRoot, 'tomflix', 'elements-play-button');
  writeFileMaking(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({
      target: 'elements/play-button',
      createdAt: '1',
      status: 'in progress',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } },
      direction: { variant: 'b', decidedAt: '2026-12-09' },
    } satisfies SketchJson),
  );
  for (const key of ['a', 'b', 'c']) writeFileMaking(join(sketchDir, key, 'direction.component.ts'), drawnSource(key));

  // Tom 09.12.: every part merges only once it is ready; picking stays allowed before.
  assert.deepEqual(
    mergeSketch({
      designRoot,
      product: 'tomflix',
      sketch: 'elements-play-button',
      isRed: () => false,
      write: writeFileMaking,
    }),
    { ok: false, reason: 'Erst mergen, wenn der Sketch ready ist.' },
  );
  assert.equal(existsSync(join(designRoot, 'tomflix', 'elements', 'play-button')), false);
});

test('an SDK merge whose waiting consumer change cannot be read changes nothing', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-merge-atomic-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const designRoot = designRootOf(join(root, 'sdk'));
  const consumer = { project: join(root, 'consumer'), product: 'tomflix' };
  const part = 'components/button';
  const sketch = 'components-button';
  const sketchDir = sketchDirOf(designRoot, 'sdk', sketch);
  const mergedDir = join(designRoot, 'sdk', 'merged-v2');
  const previous = drawnSource('previous').replace('et-variant-merge-previous', 'et-button');

  writeFileMaking(join(mergedDir, part, 'direction.component.ts'), previous);
  writeFileMaking(join(designRoot, 'sdk', 'merged-v2.json'), JSON.stringify({ [part]: { variant: 'a' } }));
  writeFileMaking(
    join(sketchDirOf(designRootOf(consumer.project), consumer.product, 'components-card'), 'sketch.json'),
    '{"target":"components/card","waitsFor":',
  );
  writeFileMaking(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({
      ...workOutChange({ b: { round: 'r1' } }),
      target: part,
      change: { part, notes: [] },
      status: 'ready',
      direction: { variant: 'b', decidedAt: '2026-12-09' },
      sdkFor: { ...consumer, part, sketch: 'components-card' },
    } satisfies SketchJson),
  );
  writeFileMaking(join(sketchDir, 'b', 'direction.component.ts'), drawnSource('b'));

  assert.throws(() => mergeSketch({ designRoot, product: 'sdk', sketch, isRed: () => false, write: writeFileMaking }));

  assert.equal(existsSync(join(sketchDir, 'sketch.json')), true);
  assert.equal(readFileSync(join(mergedDir, part, 'direction.component.ts'), 'utf8'), previous);
  assert.deepEqual(readJson(join(designRoot, 'sdk', 'merged-v2.json')), { [part]: { variant: 'a' } });
});
