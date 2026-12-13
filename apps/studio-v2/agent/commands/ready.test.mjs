import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { designRootOf, sketchDirOf } from '../../server/sketch-actions.mts';
import { describeDirection } from './ready.mjs';
import { forgetStudioUrl, recordStudioUrl } from '../../server/cell-picture.mts';
import { DIRECTION_ENTRY } from '../../server/sketch-store.mts';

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
    assert.match(output, /Problem in cell a: .*NG0955.*"Poster B" at index "0" and "6"/u);
    assert.match(output, /Problem in cell a: kaputtes Bild <img alt="Plakat: Poster B">/u);
    assert.match(output, /Problem in cell a: kaputtes Bild <img alt="Plakat: undefined">/u);
  });
});

describe('ready of a page with a live site', () => {
  const fixture = new URL('../../e2e/fixture-project/', import.meta.url);
  const script = fileURLToPath(new URL('../sketch-agent.mjs', import.meta.url));
  const product = 'app-a';
  const sketch = 'pages-start';

  const livePage = `<!doctype html><html lang="de"><body>
<header><a href="/">App A</a></header>
<main><section><h2>Willkommen</h2><p>Text</p></section></main>
<footer>Impressum</footer>
<script>
  setTimeout(() => {
    const banner = document.createElement('div');
    banner.id = 'consent-banner';
    banner.style.cssText = 'position:fixed;bottom:0;left:0;right:0;padding:16px';
    banner.textContent = 'Diese Seite verwendet Cookies.';
    document.body.append(banner);
  }, 100);
</script></body></html>`;

  const serveLiveSite = async (t) => {
    const server = createServer((_, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(livePage);
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    t.after(() => server.close());
    return `http://127.0.0.1:${server.address().port}/`;
  };

  const runAgent = (project, ...args) =>
    new Promise((done) => {
      const child = spawn(process.execPath, [script, ...args], { cwd: project });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk) => (stdout += chunk));
      child.stderr.on('data', (chunk) => (stderr += chunk));
      child.on('close', (status) => done({ status, stdout, stderr }));
    });

  const runAgentSync = (project, args) =>
    spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8', timeout: 120000 });

  function drawnPage(t) {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-live-site-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const typography = runAgentSync(project, [
      'create',
      '--new-product',
      '--product',
      product,
      '--layer',
      'foundations',
      '--name',
      'typography',
    ]);
    assert.equal(typography.status, 0, typography.stderr);
    const created = runAgentSync(project, [
      'create',
      '--product',
      product,
      '--layer',
      'pages',
      '--name',
      'start',
      '--directions',
      'a',
      '--brief',
      'Startseite',
    ]);
    assert.equal(created.status, 0, created.stderr);
    const entry = join(sketchDirOf(designRoot, product, sketch), 'a', DIRECTION_ENTRY);
    writeFileSync(entry, readFileSync(entry, 'utf8').replace('template: ``', 'template: `<header>App A</header>`'));
    const described = runAgentSync(project, [
      'describe',
      '--product',
      product,
      '--sketch',
      sketch,
      '--direction',
      'a',
      '--description',
      'Idee',
      '--cost',
      'wenig',
    ]);
    assert.equal(described.status, 0, described.stderr);
    return { project, designRoot };
  }

  test('ready of a page names the live site cookie banner as an open point and exits 0', async (t) => {
    const url = await serveLiveSite(t);
    const { project } = drawnPage(t);

    const before = await runAgent(project, 'ready', '--product', product, '--sketch', sketch, '--blocks', 'none');
    assert.equal(before.status, 0, before.stderr);
    assert.doesNotMatch(before.stdout, /consent-banner/u);

    const scanned = await runAgent(project, 'live-site', '--product', product, '--url', url);
    assert.equal(scanned.status, 0, scanned.stderr);
    assert.match(
      scanned.stdout,
      /overlay-consent-banner: overlay "consent-banner" \("Diese Seite verwendet Cookies\."\) on \//u,
    );

    const ready = await runAgent(project, 'ready', '--product', product, '--sketch', sketch, '--blocks', 'none');
    assert.equal(ready.status, 0, ready.stderr);
    assert.match(
      ready.stdout,
      /overlay-consent-banner: overlay "consent-banner" \("Diese Seite verwendet Cookies\."\) on \//u,
    );

    const answered = await runAgent(
      project,
      'live-site',
      '--product',
      product,
      '--block',
      'overlay-consent-banner',
      '--open',
      'Cookie-Banner fehlt',
    );
    assert.equal(answered.status, 0, answered.stderr);
  });
});
