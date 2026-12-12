import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { isPortTaken } from '../electron/server-ready.mjs';

const workspace = fileURLToPath(new URL('../../..', import.meta.url));
const fixture = fileURLToPath(new URL('./fixture-project', import.meta.url));
const config = resolve(workspace, process.env['STUDIO_V2_CONFIG'] ?? 'apps/studio-v2/vite.config.mts');
const freePort = () =>
  new Promise((done, fail) => {
    const probe = createServer();
    probe.once('error', fail);
    probe.listen(0, '127.0.0.1', () => {
      const { port: free } = probe.address();
      probe.close(() => done(free));
    });
  });
const port = process.env['STUDIO_V2_E2E_PORT'] ? Number(process.env['STUDIO_V2_E2E_PORT']) : await freePort();

if (await isPortTaken(port)) {
  console.error(`flow 10 refused: another server holds port ${port}; unset STUDIO_V2_E2E_PORT to use a free port`);
  process.exit(1);
}
const shots = process.env['STUDIO_V2_E2E_SHOTS'] ?? null;
const base = `http://127.0.0.1:${port}`;
const scratch = join(tmpdir(), `studio-v2-flow10-${process.pid}`);
const design = join(scratch, '.ethlete', 'design');
const agentScript = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));

const product = 'tomflix';
const sketchName = 'wide-bar';
const sketch = 'components-wide-bar';
const target = 'components/wide-bar';
const failures = [];
const expect = (ok, message) => {
  if (!ok) failures.push(message);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
};

const agent = (command, ...args) =>
  spawnSync(process.execPath, [agentScript, command, '--project', scratch, ...args], { encoding: 'utf8' });
const sketchDir = (sketch) => join(design, product, 'sketches', sketch);

const waitFor = async (check, what, timeout = 20000) => {
  for (const started = Date.now(); Date.now() - started < timeout; await new Promise((r) => setTimeout(r, 100))) {
    if (await check()) return true;
  }
  expect(false, `timed out: ${what}`);
  throw new Error(`timed out: ${what}`);
};

const startServer = async () => {
  const vite = join(workspace, 'node_modules', '.bin', 'vite');
  const server = spawn(vite, ['--config', config, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: workspace,
    env: { ...process.env, STUDIO_V2_PROJECT: scratch, STUDIO_V2_PORT: String(port), STUDIO_V2_WATCH: 'project' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  let log = '';
  server.stdout.on('data', (chunk) => (log += chunk));
  server.stderr.on('data', (chunk) => (log += chunk));
  await waitFor(
    () => {
      if (server.exitCode !== null) throw new Error(`server exited:\n${log}`);
      return fetch(`${base}/`).then(
        (res) => res.ok,
        () => false,
      );
    },
    `server on :${port}\n${log}`,
    60000,
  );
  server.on('exit', () => log && !serverStopping && console.log(log));
  return server;
};

let serverStopping = false;

const stopServer = async (server) => {
  serverStopping = true;
  if (server.exitCode !== null) return;
  const exited = new Promise((done) => server.once('exit', done));
  process.kill(-server.pid, 'SIGTERM');
  const timer = setTimeout(() => process.kill(-server.pid, 'SIGKILL'), 5000);
  await exited;
  clearTimeout(timer);
};

const openSketch = async (page, target) => {
  await page.locator(`nav button[aria-label="${target}"]`).click();
  await page.locator('h2', { hasText: target }).waitFor();
};

const wideDirection = (key) => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-${sketchName}-${key}',
  template: '<p class="wide" style="width: 1800px; margin: 0">Breite Richtung ${key}</p>',
})
export default class DirectionComponent {}
`;

const measure = (page) =>
  page.evaluate(() => {
    const scroller = document.querySelector('[data-sketch-title]').closest('.overflow-auto');
    const panel = document.querySelector('aside').getBoundingClientRect();
    const x = (selector) => document.querySelector(selector).getBoundingClientRect().x;
    return {
      scrollLeft: scroller.scrollLeft,
      panelRight: panel.right,
      scrollerLeft: scroller.getBoundingClientRect().left,
      header: x('[data-sketch-title]'),
      roundRow: x('[data-round="r1"] h3'),
      directionA: x('[data-round="r1"] et-direction-cell[data-direction="a"]'),
    };
  });

const playFlow = async (page) => {
  expect(
    agent('create', '--product', product, '--layer', 'components', '--name', sketchName).status === 0,
    `the agent creates ${target}`,
  );
  for (const key of ['a', 'b'])
    writeFileSync(join(sketchDir(sketch), key, 'direction.component.ts'), wideDirection(key));
  await openSketch(page, target);
  await page.locator('[data-round="r1"] et-direction-cell[data-direction="a"]').first().waitFor();
  await page.waitForTimeout(500);
  const rest = await measure(page);
  console.log(`rest ${JSON.stringify(rest)}`);
  expect(
    Math.abs(rest.header - rest.roundRow) < 1,
    `header x (${rest.header}) equals the round row x (${rest.roundRow})`,
  );
  await page.evaluate(() => {
    document.querySelector('[data-sketch-title]').closest('.overflow-auto').scrollLeft = 300;
  });
  await page.waitForTimeout(200);
  const scrolled = await measure(page);
  console.log(`scrolled ${JSON.stringify(scrolled)}`);
  expect(
    scrolled.scrollerLeft >= scrolled.panelRight,
    `the scroll area starts at ${scrolled.scrollerLeft}, right of the panel (${scrolled.panelRight}), so a wide direction never slides under it`,
  );
  expect(
    Math.abs(scrolled.header - scrolled.roundRow) < 1,
    `scrolled, header x (${scrolled.header}) equals the round row x (${scrolled.roundRow})`,
  );
  if (shots) await page.screenshot({ path: `${shots}.png` });
};

const mediaCount = 50;

const playSampleMedia = async (page) => {
  const samples = join(design, product, 'sample-data');
  mkdirSync(join(samples, 'media'), { recursive: true });
  const records = [];
  const imports = [];
  for (let index = 0; index < mediaCount; index++) {
    writeFileSync(
      join(samples, 'media', `poster-${index}.svg`),
      `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><rect width="40" height="60" fill="#${index % 10}a${index % 10}a${index % 10}a"/></svg>`,
    );
    imports.push(`import poster${index} from './media/poster-${index}.svg';`);
    records.push(`  r${index}: { title: 'Film ${index}', poster: poster${index} },`);
  }
  writeFileSync(join(samples, 'shapes.ts'), 'export type Film = { title: string; poster: string };\n');
  writeFileSync(join(samples, 'films.ts'), `${imports.join('\n')}\nexport default {\n${records.join('\n')}\n};\n`);
  writeFileSync(
    join(samples, 'parts.json'),
    JSON.stringify({ 'components/film-card': { film: { shape: 'Film', records: 'films', cases: ['r0'] } } }),
  );
  const partDir = join(design, product, 'components/film-card');
  mkdirSync(partDir, { recursive: true });
  writeFileSync(
    join(partDir, 'direction.component.ts'),
    `import { Component, input } from '@angular/core';
import type { Film } from '@samples';

@Component({
  selector: 'et-merged-film-card',
  template: '<article><img [src]="film().poster" [alt]="film().title" width="40" height="60" /></article>',
})
export default class FilmCardComponent {
  readonly film = input.required<Film>();
}
`,
  );
  const mergedFile = join(design, product, 'merged.json');
  writeFileSync(
    mergedFile,
    JSON.stringify({
      ...JSON.parse(readFileSync(mergedFile, 'utf8')),
      'components/film-card': { variant: 'a', decidedBy: 'user', at: new Date().toISOString() },
    }),
  );

  const mediaRequests = [];
  page.on('request', (request) => {
    if (request.url().includes('/sample-data/media/')) mediaRequests.push(request.url());
  });
  await page.locator(`nav button[data-product="${product}"][aria-label="components/film-card · gemergt"]`).click();
  const poster = page.locator('[data-part-grid] et-direction-cell article img').first();
  await poster.waitFor({ timeout: 30000 });
  await waitFor(() => poster.evaluate((image) => image.naturalWidth > 0), 'the drawn record shows its poster');
  await page.waitForTimeout(1500);
  expect(
    mediaRequests.length === 1,
    `a part drawing one of ${mediaCount} sample records loads one media file, not the whole set (${mediaRequests.length})`,
  );
};

let server = null;
let browser = null;
const consoleLines = [];
const errors = [];

try {
  mkdirSync(scratch, { recursive: true });
  cpSync(fixture, scratch, { recursive: true });
  writeFileSync(join(scratch, 'package.json'), JSON.stringify({ name: 'flow-10-project', private: true }));
  const sdkDir = join(scratch, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'fesm2022'), { recursive: true });
  writeFileSync(
    join(sdkDir, 'package.json'),
    JSON.stringify({
      name: '@ethlete/components',
      version: '0.0.0',
      exports: {
        './package.json': './package.json',
        '.': './src/index.ts',
        './bracket': './bracket/index.ts',
        './testing': './testing/index.ts',
      },
    }),
  );
  for (const entry of ['src', 'bracket', 'testing'])
    symlinkSync(join(workspace, 'libs/components', entry), join(sdkDir, entry));
  writeFileSync(
    join(sdkDir, 'fesm2022', 'ethlete-components.mjs'),
    'i0.ɵɵngDeclareComponent({ minVersion: "17.0.0", selector: "et-button, button[et-button]" });\n',
  );
  server = await startServer();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: 'de-DE' });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on(
    'console',
    (message) => message.type() !== 'debug' && consoleLines.push(`${message.type()}: ${message.text()}`),
  );
  await page.goto(`${base}/`);
  await page.locator('nav li').first().waitFor({ timeout: 30000 });

  await playFlow(page);
  await playSampleMedia(page);
} catch (error) {
  failures.push(String(error));
  console.log(`FAIL ${error}`);
  console.log(`console at the failure:\n${consoleLines.slice(-8).join('\n').slice(0, 1500)}`);
} finally {
  await browser?.close();
  if (server) await stopServer(server);
  rmSync(scratch, { recursive: true, force: true });
}

expect(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
console.log(failures.length ? `${failures.length} failure(s)` : 'flow 10 passed');
process.exit(failures.length ? 1 : 0);
