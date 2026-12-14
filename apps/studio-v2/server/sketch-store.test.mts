import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { DIRECTION_ENTRY, readDesign, sketchStore } from './sketch-store.mts';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createServer } from 'vite';
import { designRootOf, emptyDirectionSource, sketchDirOf, writeFileMaking } from './sketch-actions.mts';
import { productThemeImportsOf } from './product-theme.mts';

describe('read race', () => {
  const fixture = fileURLToPath(new URL('../e2e/fixture-project', import.meta.url));

  const mutatorSource = `
const fs = require('node:fs');
const { join } = require('node:path');
const { parentPort, workerData } = require('node:worker_threads');
const { source, copy, mode, stopAt } = workerData;
const file = join(source, 'sketch.json');
const text = fs.readFileSync(file, 'utf8');
parentPort.postMessage('started');
while (Date.now() < stopAt) {
  if (mode === 'remove') {
    fs.cpSync(source, copy, { recursive: true });
    fs.rmSync(copy, { recursive: true, force: true });
  } else {
    fs.writeFileSync(file, '');
    fs.writeFileSync(file, text);
  }
}
parentPort.postMessage('done');
`;

  const readsDuring = async (mode: 'remove' | 'rewrite') => {
    const root = mkdtempSync(join(tmpdir(), 'design-read-race-'));

    try {
      cpSync(fixture, root, { recursive: true });
      const sketches = join(root, '.ethlete', 'design', 'tomflix', 'sketches');
      const source = join(sketches, 'foundations-farben');
      const sketchCount = readDesign(root).sketches.length;
      const stopAt = Date.now() + 2000;
      const worker = new Worker(mutatorSource, {
        eval: true,
        workerData: { source, copy: join(sketches, 'foundations-farben-copy'), mode, stopAt },
      });
      await new Promise((started) => worker.once('message', started));
      const finished = new Promise((done) => worker.once('message', done));
      const failures: string[] = [];
      let reads = 0;

      while (Date.now() < stopAt) {
        reads++;
        try {
          const { sketches: read } = readDesign(root);
          assert.ok(read.length >= sketchCount - 1, `a read lost more than the sketch being written: ${read.length}`);
        } catch (error) {
          failures.push(String(error instanceof Error ? error.message : error));
        }
      }

      await finished;
      await worker.terminate();

      return { reads, failures };
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };

  test('readDesign never throws while a sketch folder is copied in and removed', async () => {
    const { reads, failures } = await readsDuring('remove');

    assert.ok(reads > 0);
    assert.deepEqual(failures.slice(0, 3), [], `${failures.length} of ${reads} reads threw`);
  });

  test('readDesign never throws while sketch.json is rewritten in place', async () => {
    const { reads, failures } = await readsDuring('rewrite');

    assert.ok(reads > 0);
    assert.deepEqual(failures.slice(0, 3), [], `${failures.length} of ${reads} reads threw`);
  });
});

describe('ready route', () => {
  test('POST /api/ready of an SDK sketch checks tokens against the theme CSS of the asking project', async (context) => {
    const root = mkdtempSync(join(tmpdir(), 'studio-v2-ready-route-'));
    context.after(() => rmSync(root, { recursive: true, force: true }));
    const projectRoot = join(root, 'project');
    const sdkRoot = join(root, 'sdk');
    const themeDir = join(projectRoot, 'node_modules', '@ethlete', 'core', 'design');
    mkdirSync(themeDir, { recursive: true });
    writeFileSync(join(themeDir, 'package.json'), '{"type":"module"}');
    writeFileSync(
      join(themeDir, 'theme-css.js'),
      `export const themeCss = () => ':root { --et-surface-background-solid: red; }';`,
    );

    const part = join(designRootOf(projectRoot), 'tomflix', 'foundations', 'colors');
    mkdirSync(part, { recursive: true });
    writeFileSync(join(part, 'direction.component.ts'), 'export const themes = { colorThemes: [] };');
    writeFileSync(
      join(designRootOf(projectRoot), 'tomflix', 'merged.json'),
      JSON.stringify({ 'foundations/colors': { variant: 'a' } }),
    );

    const sketchDir = sketchDirOf(designRootOf(sdkRoot), 'sdk', 'button');
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    writeFileSync(
      join(sketchDir, 'sketch.json'),
      JSON.stringify({
        target: 'components/button',
        sdkFor: { project: projectRoot, product: 'tomflix' },
        rounds: [{ directions: ['a'] }],
        status: 'in progress',
      }),
    );
    writeFileSync(
      join(sketchDir, 'a', 'direction.component.ts'),
      'export const chip = { styles: `:host .chip { background: var(--et-surface-background-solid); }` };',
    );

    const server = await createServer({
      root: projectRoot,
      configFile: false,
      logLevel: 'silent',
      server: { middlewareMode: true, watch: null },
      appType: 'custom',
      plugins: [sketchStore(projectRoot, sdkRoot)],
    });
    context.after(() => server.close());

    const http = createHttpServer(server.middlewares);
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
    context.after(() => http.close());
    const { port } = http.address() as AddressInfo;

    const response = await fetch(`http://127.0.0.1:${port}/api/ready`, {
      method: 'POST',
      body: JSON.stringify({ product: 'sdk', sketch: 'button' }),
    });

    assert.equal(response.status, 200, await response.text());
  });
});

describe('scope in the summary', () => {
  const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));
  const product = 'tomflix';

  test('the summary of a change sketch carries its scope, a sketch without one null', (context) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sketch-scope-')));
    context.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const scope = {
      note: 'N1',
      caseId: 'tonal-focus',
      theme: { surface: null, color: 'error' },
      forms: [{ inputs: { variant: 'tonal' }, caseId: 'tonal-focus', theme: { surface: null, color: 'error' } }],
      touches: ['interaction:focus-visible', 'color:error'],
    };
    const dir = sketchDirOf(designRootOf(project), product, 'components-film-card');
    writeFileMaking(
      join(dir, 'sketch.json'),
      JSON.stringify({
        target: 'components/film-card',
        status: 'in progress',
        rounds: [{ key: 'r1' }],
        variantInfo: { a: { round: 'r1' } },
        mode: 'three-directions',
        change: { part: 'components/film-card', notes: ['N1'] },
        scope,
      }),
    );
    writeFileMaking(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource('et-variant-scope-a'));
    const summaryOf = (sketch: string) =>
      readDesign(project).sketches.find((entry) => entry.product === product && entry.id === sketch);

    assert.deepEqual(summaryOf('components-film-card')?.scope, scope);
    assert.equal(summaryOf('elements-kopfleiste')?.scope, null);
  });

  test('an SDK rebuild round takes the theme parts of the consumer it was noted in', (context) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sketch-scope-')));
    const sdk = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sketch-scope-sdk-')));
    context.after(() => [project, sdk].forEach((dir) => rmSync(dir, { recursive: true, force: true })));
    cpSync(fixture, project, { recursive: true });
    const consumer = { project, product: 'praxis' };
    const dir = sketchDirOf(designRootOf(sdk), 'sdk', 'components-button');
    writeFileMaking(
      join(dir, 'sketch.json'),
      JSON.stringify({
        target: 'components/button',
        status: 'in progress',
        rounds: [{ key: 'r1' }],
        variantInfo: { a: { round: 'r1' } },
        mode: 'three-directions',
        change: { part: 'components/button', notes: ['N1'] },
        scope: {
          note: 'N1',
          caseId: 'danger',
          theme: { surface: null, color: 'error' },
          forms: [{ inputs: { variant: 'filled' }, caseId: 'danger', theme: { surface: null, color: 'error' } }],
          touches: ['interaction:rest', 'color:error'],
          consumer,
        },
      }),
    );
    writeFileMaking(
      join(dir, 'a', 'direction.component.ts'),
      emptyDirectionSource('et-variant-sdk-components-button-a'),
    );
    const themes = readDesign(project, undefined, sdk).sketches.find(
      (entry) => entry.product === 'sdk' && entry.id === 'components-button',
    )?.directions[0]?.themes;
    const expected = productThemeImportsOf(designRootOf(project), consumer.product);

    assert.ok(expected.length, 'the consumer has no theme parts');
    assert.deepEqual(themes, expected);
  });
});

describe('widths in the summary', () => {
  const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));
  const product = 'tomflix';

  const projectWith = (context: { after: (fn: () => void) => void }, sketch: string, json: object) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sketch-widths-')));
    context.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const dir = sketchDirOf(designRoot, product, sketch);
    writeFileMaking(join(dir, 'sketch.json'), JSON.stringify(json));
    writeFileMaking(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource(`et-variant-${sketch}-a`));

    return { project, designRoot };
  };

  const summaryOf = (project: string, sketch: string) =>
    readDesign(project).sketches.find((entry) => entry.product === product && entry.id === sketch);

  test('a page sketch lists both widths of a product with two presets; an element sketch none', (context) => {
    const { project, designRoot } = projectWith(context, 'pages-start', {
      target: 'pages/start',
      status: 'in progress',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
    });
    writeFileSync(
      join(designRoot, 'config.json'),
      JSON.stringify({
        products: {
          [product]: { presets: { tablet: { width: 768, height: 1024 }, wide: { width: 1920, height: 1080 } } },
        },
      }),
    );

    assert.deepEqual(summaryOf(project, 'pages-start')?.widths, [
      { name: 'tablet', width: 768, height: 1024 },
      { name: 'wide', width: 1920, height: 1080 },
    ]);
    assert.deepEqual(summaryOf(project, 'elements-kopfleiste')?.widths, []);
    assert.deepEqual(summaryOf(project, 'foundations-farben')?.widths, []);
  });

  test('a component sketch lists no widths, so it is drawn at its own size; the product widths stay known', (context) => {
    const { project } = projectWith(context, 'components-price-list', {
      target: 'components/price-list',
      status: 'in progress',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
    });

    assert.deepEqual(summaryOf(project, 'components-price-list')?.widths, []);
    assert.deepEqual(summaryOf(project, 'components-price-list')?.productWidths, [390, 1440]);
  });

  test('a sub-sketch of a page lists the widths of the product, since its cell shows the page', (context) => {
    const { project, designRoot } = projectWith(context, 'pages-start', {
      target: 'pages/start',
      status: 'ready',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
    });
    const dir = sketchDirOf(designRoot, product, 'components-post-card');
    writeFileMaking(
      join(dir, 'sketch.json'),
      JSON.stringify({
        target: 'components/post-card',
        status: 'in progress',
        parent: { sketch: 'pages-start', direction: 'a' },
        rounds: [{ key: 'r1' }],
        variantInfo: { a: { round: 'r1' } },
      }),
    );
    writeFileMaking(
      join(dir, 'a', 'direction.component.ts'),
      emptyDirectionSource('et-variant-components-post-card-a'),
    );

    assert.deepEqual(
      summaryOf(project, 'components-post-card')?.widths.map(({ width }) => width),
      summaryOf(project, 'pages-start')?.widths.map(({ width }) => width),
    );
    assert.ok((summaryOf(project, 'components-post-card')?.widths.length ?? 0) > 1);
  });

  test('a merged page lists the widths of the product, a merged component none', (context) => {
    const { project, designRoot } = projectWith(context, 'pages-start', {
      target: 'pages/start',
      status: 'ready',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
    });
    for (const part of ['pages/start', 'components/teaser'])
      writeFileMaking(join(designRoot, product, part, DIRECTION_ENTRY), emptyDirectionSource('et-merged'));
    writeFileSync(
      join(designRoot, product, 'merged.json'),
      JSON.stringify({ 'pages/start': { variant: 'a' }, 'components/teaser': { variant: 'a' } }),
    );
    const parts = readDesign(project).parts.filter((entry) => entry.product === product);

    assert.deepEqual(
      parts.find(({ part }) => part === 'pages/start')?.widths.map(({ width }) => width),
      summaryOf(project, 'pages-start')?.widths.map(({ width }) => width),
    );
    assert.ok((parts.find(({ part }) => part === 'pages/start')?.widths.length ?? 0) > 1);
    assert.deepEqual(parts.find(({ part }) => part === 'components/teaser')?.widths, []);
  });

  test('a change sketch lists the container width of each user, unknown as null', (context) => {
    const containers = [
      { user: 'components/film-rail', width: 320 },
      { user: 'components/film-teaser', width: null },
    ];
    const { project } = projectWith(context, 'components-film-card', {
      target: 'components/film-card',
      status: 'in progress',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
      change: { part: 'components/film-card', notes: [], containers },
    });

    assert.deepEqual(summaryOf(project, 'components-film-card')?.containers, containers);
  });
});
