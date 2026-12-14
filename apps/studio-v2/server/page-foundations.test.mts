import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { mergePickedPageFoundations } from './page-foundations.mts';
import { designRootOf, readJson, sketchDirOf, type SketchJson } from './sketch-actions.mts';
import { markReady } from './sketch-ready.mts';
import { sketchStore } from './sketch-store.mts';
import { radwerkAfterLogoMerge } from './__fixtures__/radwerk-2.mts';

const product = 'mediathek';
const sketch = 'pages-start';
const proposals =
  '--et-spacing: 0.5rem; --et-radius-xs: 2px; --et-radius-sm: 4px; --et-radius-md: 8px; --et-radius-lg: 12px; ' +
  "--et-radius-xl: 16px; --et-radius-full: 9999px; --et-font-family: 'Inter', sans-serif; " +
  '--brand-background: #101418; --brand-text: #f2f4f8; --brand-accent: #3d8bff;';

const directionOf = (host: string) =>
  `import { Component } from '@angular/core';
@Component({
  selector: 'et-variant-${product}-${sketch}-a',
  template: \`<main class="gap-4 p-4">Start</main>\`,
  styles: \`:host { display: block; ${host} } main { background: var(--brand-background); }\`,
})
export default class DirectionComponent {}
`;

const freshProduct = (context: TestContext, host: string) => {
  const project = mkdtempSync(join(tmpdir(), 'studio-v2-page-foundations-'));
  context.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = designRootOf(project);
  mkdirSync(designRoot, { recursive: true });
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
  );
  const directory = sketchDirOf(designRoot, product, sketch);
  mkdirSync(join(directory, 'a'), { recursive: true });
  writeFileSync(join(directory, 'a', 'direction.component.ts'), directionOf(host));
  writeFileSync(
    join(directory, 'sketch.json'),
    JSON.stringify({
      target: 'pages/start',
      status: 'in progress',
      blocks: [],
      rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
      variantInfo: { a: { round: 'r1', note: '', description: 'Start', cost: 'klein' } },
    } satisfies SketchJson),
  );

  return { project, designRoot, directory };
};

const readyOf = (designRoot: string) =>
  markReady({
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
  });

test('ready refuses a direction of the first page that proposes no --et-spacing', (context) => {
  const { designRoot } = freshProduct(context, proposals.replace('--et-spacing: 0.5rem; ', ''));
  const result = readyOf(designRoot);

  assert.equal(result.ok, false);
  assert.match(result.ok ? '' : result.reason, /Richtung a: die erste Seite schlägt die Grundlagen vor.*--et-spacing/u);
});

test('ready takes a first page that proposes every missing foundation on its :host', (context) => {
  const { designRoot } = freshProduct(context, proposals);
  const result = readyOf(designRoot);

  assert.doesNotMatch(result.ok ? '' : result.reason, /Grundlagen|feste Farben/u);
});

test('the pick of a first page in Studio merges the foundations its direction proposes', async (context) => {
  const { project, designRoot } = freshProduct(context, proposals);
  const { createServer } = await import('vite');
  const server = await createServer({
    configFile: false,
    logLevel: 'silent',
    root: project,
    plugins: [sketchStore(project)],
    server: { port: 0, host: '127.0.0.1' },
  });
  context.after(() => server.close());
  await server.listen();
  const url = server.resolvedUrls?.local[0] ?? '';
  const pick = await fetch(new URL('api/pick', url), {
    method: 'POST',
    body: JSON.stringify({ product, sketch, direction: 'a' }),
  }).then((response) => response.json());

  assert.deepEqual(pick, { ok: true });
  const partOf = (part: string) => readFileSync(join(designRoot, product, part, 'direction.component.ts'), 'utf8');

  assert.match(partOf('foundations/spacing'), /--et-spacing: 0\.5rem;/u);
  assert.match(partOf('foundations/radius'), /--et-radius-md: 8px;/u);
  assert.match(partOf('foundations/typography'), /--et-font-family-heading: 'Inter', sans-serif;/u);
  assert.match(partOf('foundations/colors'), /background: '16 20 24'/u);
  assert.deepEqual(Object.keys(readJson<Record<string, unknown>>(join(designRoot, product, 'merged.json'))).sort(), [
    'foundations/colors',
    'foundations/radius',
    'foundations/spacing',
    'foundations/typography',
  ]);
  assert.deepEqual(mergePickedPageFoundations({ designRoot, product, sketch, write: writeFileSync }), []);
  assert.ok(existsSync(join(sketchDirOf(designRoot, product, sketch), 'sketch.json')));
});

test('ready refuses a first page whose font token names a family nothing loads', (context) => {
  const { designRoot } = freshProduct(context, proposals.replace("'Inter', sans-serif", "'Georgia', serif"));
  const result = readyOf(designRoot);

  assert.equal(result.ok, false);
  assert.match(
    result.ok ? '' : result.reason,
    /--et-font-family nennt die Schrift Georgia.*Inter.*font --product mediathek/u,
  );
});

test('ready takes a font token that names a font file of the product', (context) => {
  const { designRoot } = freshProduct(context, proposals.replace("'Inter', sans-serif", "'Fraunces', serif"));
  const fonts = join(designRoot, product, 'assets', 'fonts');
  mkdirSync(fonts, { recursive: true });
  writeFileSync(join(fonts, 'fraunces-400-normal.woff2'), '');

  const result = readyOf(designRoot);

  assert.doesNotMatch(result.ok ? '' : result.reason, /Schrift/u);
});

test('ready takes the --brand-* colours a first page proposed before the logo merge, until the colours merge', (context) => {
  const { designRoot, product: radwerk, sketch: auftraege } = radwerkAfterLogoMerge(context);
  const result = markReady({
    designRoot,
    product: radwerk,
    sketch: auftraege,
    compileErrorOf: () => null,
    layoutOf: () => [],
    switchFailuresOf: () => [],
    typeErrorsOf: () => new Map<string, string>(),
    templateCheckOf: () => ({ errors: new Map<string, string[]>(), unusedImports: new Map<string, string[]>() }),
    themeVars: { defined: new Set<string>(), channels: new Set<string>() },
    write: writeFileSync,
  });

  assert.doesNotMatch(result.ok ? '' : result.reason, /feste Farben/u);
});

const readyAt = (designRoot: string, product: string, sketch: string) =>
  markReady({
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
  });

const drawSecondPage = (designRoot: string, product: string) => {
  const from = sketchDirOf(designRoot, product, 'pages-auftraege');
  const to = sketchDirOf(designRoot, product, 'pages-rechnungen');
  mkdirSync(join(to, 'a'), { recursive: true });
  writeFileSync(join(to, 'a', 'direction.component.ts'), readFileSync(join(from, 'a', 'direction.component.ts')));
  const json = readJson<SketchJson>(join(from, 'sketch.json'));
  writeFileSync(
    join(to, 'sketch.json'),
    JSON.stringify({ ...json, target: 'pages/rechnungen', status: 'draft', direction: undefined, recheck: undefined }),
  );
};

test('ready takes the --brand-* colours of a page drawn after the logo pick, until the colours merge', (context) => {
  const { designRoot, product: radwerk } = radwerkAfterLogoMerge(context);
  drawSecondPage(designRoot, radwerk);

  const result = readyAt(designRoot, radwerk, 'pages-rechnungen');

  assert.doesNotMatch(result.ok ? '' : result.reason, /feste Farben/u);
});

test('ready refuses --brand-* colours on a page once the product colours are merged', (context) => {
  const { designRoot, product: radwerk } = radwerkAfterLogoMerge(context);
  drawSecondPage(designRoot, radwerk);
  const productDir = join(designRoot, radwerk);
  mkdirSync(join(productDir, 'foundations', 'colors'), { recursive: true });
  writeFileSync(join(productDir, 'foundations', 'colors', 'direction.component.ts'), '');
  const merged = readJson<Record<string, unknown>>(join(productDir, 'merged.json'));
  writeFileSync(
    join(productDir, 'merged.json'),
    JSON.stringify({
      ...merged,
      'foundations/colors': { hash: 'x', variant: 'a', decidedBy: 'user', at: '2026-12-14T08:00:00.000Z' },
    }),
  );

  const result = readyAt(designRoot, radwerk, 'pages-rechnungen');

  assert.match(result.ok ? '' : result.reason, /feste Farben/u);
});
