import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  console.error(`flow 11 refused: another server holds port ${port}; unset STUDIO_V2_E2E_PORT to use a free port`);
  process.exit(1);
}
const base = `http://127.0.0.1:${port}`;
const scratch = join(tmpdir(), `studio-v2-flow11-${process.pid}`);
const design = join(scratch, '.ethlete', 'design');
const product = 'tomflix';
const longPart = 'components/preisliste-mit-staffelpreisen-und-mengenrabatt';

const failures = [];
const expect = (ok, message) => {
  if (!ok) failures.push(message);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
};

const waitFor = async (check, what, timeout = 20000) => {
  for (const started = Date.now(); Date.now() - started < timeout; await new Promise((r) => setTimeout(r, 100))) {
    if (await check()) return true;
  }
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
  return server;
};

const stopServer = async (server) => {
  if (server.exitCode !== null) return;
  const exited = new Promise((done) => server.once('exit', done));
  process.kill(-server.pid, 'SIGTERM');
  const timer = setTimeout(() => process.kill(-server.pid, 'SIGKILL'), 5000);
  await exited;
  clearTimeout(timer);
};

let server = null;
let browser = null;

try {
  mkdirSync(scratch, { recursive: true });
  cpSync(fixture, scratch, { recursive: true });
  writeFileSync(join(scratch, 'package.json'), JSON.stringify({ name: 'flow-11-project', private: true }));
  const mergedFile = join(design, product, 'merged.json');
  const merged = JSON.parse(readFileSync(mergedFile, 'utf8'));
  const [first] = Object.keys(merged);
  merged[longPart] = { ...merged[first] };
  writeFileSync(mergedFile, JSON.stringify(merged, null, 2));
  mkdirSync(join(design, product, longPart), { recursive: true });
  writeFileSync(
    join(design, product, longPart, 'direction.component.ts'),
    "import { Component } from '@angular/core';\n\n@Component({ selector: 'et-long', template: '<p>Lang</p>' })\nexport default class LongComponent {}\n",
  );
  server = await startServer();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: 'de-DE' });
  await page.goto(`${base}/`);
  await page.locator('nav li').first().waitFor({ timeout: 30000 });

  const rows = page.locator(`nav[aria-label="Sketches"] button[data-product="${product}"]`);
  const long = rows.filter({ hasText: 'mengenrabatt' }).first();
  await long.waitFor({ timeout: 30000 });

  const measured = await page.evaluate(
    ({ product: name }) => {
      const buttons = [...document.querySelectorAll(`nav[aria-label="Sketches"] button[data-product="${name}"]`)];
      const nav = document.querySelector('nav[aria-label="Sketches"]');
      const heights = buttons.map((button) => ({
        text: button.textContent.trim(),
        h: button.getBoundingClientRect().height,
      }));
      const longButton = buttons.find((button) => button.textContent.includes('mengenrabatt'));
      const label = longButton.querySelector('span.min-w-0');

      return {
        heights,
        navWidth: nav.getBoundingClientRect().width,
        navScroll: nav.scrollWidth,
        clipped: label.scrollWidth > label.clientWidth + 1,
        label: label.textContent.replace(/\s+/g, ''),
        aria: longButton.getAttribute('aria-label'),
      };
    },
    { product },
  );
  const rowHeights = measured.heights.filter((row) => !row.text.includes('mengenrabatt')).map((row) => row.h);

  expect(!measured.clipped, 'the long part name is not clipped');
  expect(measured.label.includes('preisliste-mit-staffelpreisen-und-mengenrabatt'), 'the full name is in the row');
  expect(measured.heights.find((row) => row.text.includes('mengenrabatt')).h > 24, 'the long name wraps to more lines');
  expect(
    rowHeights.every((h) => h === 24),
    `short names keep the 24px row (${[...new Set(rowHeights)]})`,
  );
  expect(measured.navScroll <= measured.navWidth + 1, 'the tree does not grow wider than its column');
  expect(measured.aria.includes(longPart), 'the row keeps its full accessible name');
} catch (error) {
  failures.push(String(error));
  console.log(`FAIL ${error}`);
} finally {
  await browser?.close();
  if (server) await stopServer(server);
  rmSync(scratch, { recursive: true, force: true });
}

console.log(failures.length ? `${failures.length} failure(s)` : 'flow 11 passed');
process.exit(failures.length ? 1 : 0);
