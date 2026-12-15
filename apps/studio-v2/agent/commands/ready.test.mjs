import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { createServer } from 'node:http';
import { sketchDirOf } from '../../server/sketch-actions.mts';
import { describeDirection, markSketchReady } from './ready.mjs';
import { forgetStudioUrl, recordStudioUrl } from '../../server/cell-picture.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-ready-config-'));

describe('describe of a direction that does not load', () => {
  test('describe names the missing module of a direction that does not load', async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'describe-load-'));
    const designRoot = join(root, '.ethlete', 'design');
    const sketchDir = sketchDirOf(designRoot, 'tomflix', 'elements-kopfleiste');
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    writeFileSync(
      join(sketchDir, 'a', 'direction.component.ts'),
      `import { SearchCapsule } from '@design/elements/search-capsule';\nexport default class DirectionComponent { capsule = SearchCapsule; }\n`,
    );
    writeFileSync(
      join(sketchDir, 'sketch.json'),
      JSON.stringify({ target: 'elements/kopfleiste', status: 'in progress', variantInfo: { a: { round: 'r1' } } }),
    );
    const printed = t.mock.method(console, 'log', () => undefined);
    t.after(() => rmSync(root, { recursive: true, force: true }));

    await describeDirection({
      designRoot,
      product: 'tomflix',
      sketch: 'elements-kopfleiste',
      direction: 'a',
      description: 'Kapsel.',
      cost: 'Ein Baustein.',
    });

    const output = printed.mock.calls.map(({ arguments: [line] }) => String(line)).join('\n');
    assert.match(output, /Richtung a: Typfehler .*Cannot find module '@design\/elements\/search-capsule'/u);
  });
});

describe('describe of a drawn cell', () => {
  const captured = {
    warning:
      'NG0955: The provided track expression resulted in duplicated keys for a given collection. Duplicated keys were: \nkey "Poster B" at index "0" and "6".',
    cell:
      '<et-direction-cell data-width="phone" data-direction="a"><div data-sk-frame style="container-type: inline-size; width: 390px">' +
      '<div data-direction-root><ul><li><img src="/poster-a.png" alt="Plakat: Poster A"></li>' +
      '<li><img src="" alt="Plakat: Poster B"></li><li><img src="" alt="Plakat: undefined"></li></ul></div></div></et-direction-cell>',
  };
  const PIXEL = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );

  test('describe names the duplicate track key and the broken images of a drawn cell', async (t) => {
    const designRoot = mkdtempSync(join(tmpdir(), 'cell-problems-'));
    const sketchDir = sketchDirOf(designRoot, 'tomflix', 'pages-start');
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'export default class DirectionComponent {}\n');
    writeFileSync(
      join(sketchDir, 'sketch.json'),
      JSON.stringify({ target: 'pages/start', status: 'in progress', variantInfo: { a: { round: 'r1' } } }),
    );
    const directionModule = `/@fs${join(sketchDir, 'a', 'direction.component.ts')}`;
    const server = createServer((request, reply) => {
      if (request.url === '/')
        return reply
          .setHeader('content-type', 'text/html')
          .end(
            `<!doctype html><body><section data-round>${captured.cell}</section>` +
              `<script type="module" src="${directionModule}?import"></script>`,
          );
      if (request.url?.startsWith(directionModule))
        return reply
          .setHeader('content-type', 'text/javascript')
          .end(
            `function DirectionComponent_Template() { console.warn(${JSON.stringify(captured.warning)}); }\nDirectionComponent_Template();\n`,
          );
      return reply.setHeader('content-type', 'image/png').end(PIXEL);
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    recordStudioUrl(designRoot, server.address());
    const printed = t.mock.method(console, 'log', () => undefined);
    t.after(() => {
      server.close();
      forgetStudioUrl(designRoot);
      rmSync(designRoot, { recursive: true, force: true });
    });

    await describeDirection({
      designRoot,
      product: 'tomflix',
      sketch: 'pages-start',
      direction: 'a',
      description: 'Kinofoyer.',
      cost: 'Fünf Bausteine.',
    });

    const output = printed.mock.calls.map(({ arguments: [line] }) => String(line)).join('\n');
    assert.match(output, /Problem in cell a: .*NG0955.*"Poster B" at index "0" and "6"\. Fix it/u);
    assert.match(output, /Problem in cell a: kaputtes Bild <img alt="Plakat: Poster B">/u);
    assert.match(output, /Problem in cell a: kaputtes Bild <img alt="Plakat: undefined">/u);
  });
});

describe('ready of an already ready page edit sketch', () => {
  const PIXEL = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );

  test('pictures the round cell: the sketch is not ready while Studio draws it', async (t) => {
    const designRoot = mkdtempSync(join(tmpdir(), 'reready-'));
    const sketchDir = sketchDirOf(designRoot, 'radwerk', 'pages-termin-buchen');
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'export default class DirectionComponent {}\n');
    const file = join(sketchDir, 'sketch.json');
    writeFileSync(
      file,
      JSON.stringify({
        target: 'pages/termin-buchen',
        status: 'ready',
        readyAt: '2026-12-15T00:21:28.000Z',
        change: { part: 'pages/termin-buchen' },
        variantInfo: { a: { round: 'r1', description: 'Kalender.', cost: 'Wenig.' } },
      }),
    );
    const cell =
      '<et-direction-cell data-width="phone" data-direction="a"><div data-sk-frame style="width: 390px">' +
      '<div data-direction-root><ul><li><img src="/day.png" alt="Tag"></li></ul></div></div></et-direction-cell>';
    const server = createServer((request, reply) => {
      if (request.url !== '/') return reply.setHeader('content-type', 'image/png').end(PIXEL);
      const ready = JSON.parse(readFileSync(file, 'utf8')).status === 'ready';
      return reply
        .setHeader('content-type', 'text/html')
        .end(
          `<!doctype html><body>${ready ? '<section data-change-ready></section>' : `<section data-round>${cell}</section>`}`,
        );
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    recordStudioUrl(designRoot, server.address());
    const printed = t.mock.method(console, 'log', () => undefined);
    t.mock.method(console, 'error', () => undefined);
    t.after(() => {
      server.close();
      forgetStudioUrl(designRoot);
      rmSync(designRoot, { recursive: true, force: true });
    });

    await describeDirection({
      designRoot,
      product: 'radwerk',
      sketch: 'pages-termin-buchen',
      direction: 'a',
      description: 'Kalender.',
      cost: 'Wenig.',
    });

    const output = printed.mock.calls.map(({ arguments: [line] }) => String(line)).join('\n');
    assert.match(output, /Picture of cell a/u);
    assert.doesNotMatch(output, /Studio shows no cell/u);
    const stored = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(stored.status, 'in progress');
    assert.equal(stored.readyAt, undefined);
  });
});

describe('ready --blocks of a page', () => {
  test('refuses a pages/<x> block: a block of a page is a part', async (t) => {
    const designRoot = mkdtempSync(join(tmpdir(), 'ready-blocks-'));
    t.after(() => rmSync(designRoot, { recursive: true, force: true }));
    const sketchDir = sketchDirOf(designRoot, 'tomflix', 'pages-home');
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'export default class DirectionComponent {}\n');
    const json = {
      target: 'pages/home',
      status: 'in progress',
      variantInfo: { a: { round: 'r1', description: 'Startseite.', cost: 'Wenig.' } },
    };
    writeFileSync(join(sketchDir, 'sketch.json'), JSON.stringify(json));

    await assert.rejects(
      markSketchReady({
        designRoot,
        product: 'tomflix',
        sketch: 'pages-home',
        blocks: 'pages/header,components/poster-card',
      }),
      /pages\/header.*components\/header/u,
    );
    assert.equal(JSON.parse(readFileSync(join(sketchDir, 'sketch.json'), 'utf8')).blocks, undefined);
  });
});
