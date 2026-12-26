import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { waitFor } from './fixtures/canvas-app.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { stopApp } from './fixtures/stop-app.mjs';
import { readFirstInFrame } from './fixtures/read-in-frame.mjs';

const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const shotDir = process.env['STUDIO_V3_SWITCH_SHOTS'];
const DEVICES = ['desktop', 'phone'];
const PRODUCTS = [
  {
    id: 'laden',
    title: 'Laden',
    text: 'Ladenkopf',
    css: ':host { display: block; padding: 40px; } .marke { color: rgb(220, 0, 0); font-size: 48px; }',
  },
  {
    id: 'verein',
    title: 'Verein',
    text: 'Vereinskopf',
    css: ':host { display: block; padding: 8px; } .marke { color: rgb(0, 120, 255); font-size: 20px; }',
  },
];

const writeAll = async (folder, files) => {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }
};

test('product switch: each product paints its own Baustein css', { timeout: 400_000 }, async (t) => {
  const project = copyOfCase('STUDIO_V3_SWITCH_CASE', 'studio-v3-switch-');
  const design = join(project, '.ethlete/design');
  const config = JSON.parse(await readFile(join(design, 'config.json'), 'utf8'));
  const [[key, entry]] = Object.entries(config.products);
  for (const { id } of PRODUCTS) {
    await cp(join(design, key), join(design, id), { recursive: true });
    for (const part of ['pages', 'elements', 'components', 'data'])
      await rm(join(design, id, part), { recursive: true, force: true });
  }
  await rm(join(design, key), { recursive: true, force: true });
  await writeFile(
    join(design, 'config.json'),
    JSON.stringify({ ...config, products: Object.fromEntries(PRODUCTS.map(({ id }) => [id, entry])) }),
  );
  for (const { id, title, text, css } of PRODUCTS)
    await writeAll(join(design, id), {
      'product.json': JSON.stringify({ name: title }),
      'start/adopted.json': JSON.stringify({ startseite: 1 }),
      'pages/start/page.json': '{ "free": true, "split": true }',
      'pages/start/page.html': '<header studio-element-kopf data-section="kopf" data-name="Kopf"></header>',
      'elements/kopf/kopf.json': '{ "name": "Kopf", "page": "start", "tag": "header" }',
      'elements/kopf/kopf.html': `<h1 class="marke">${text}</h1>`,
      'elements/kopf/kopf.css': css,
      'pages/start/layouts-round-1/alt.html': '<header data-section="kopf" data-name="Kopf"><h1>Alt</h1></header>',
      'pages/start/layouts-round-1/alt.css': '',
      'pages/start/layouts-round-1/alt.json': '{ "name": "Alt", "why": "Ein Satz.", "recommended": true }',
      'pages/start/kopf-round-1/a.json': '{}',
    });
  const work = await mkdtemp(join(tmpdir(), 'studio-v3-switch-work-'));
  const cdpPort = await freePort();
  const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
    env: {
      ...process.env,
      XDG_CONFIG_HOME: join(work, 'config'),
      CLAUDE_CONFIG_DIR: join(work, 'claude-config'),
      CODEX_HOME: join(work, 'codex-config'),
      STUDIO_V3_PROJECT: project,
      STUDIO_V3_PORT: '0',
      STUDIO_V3_RECORD: '',
    },
    stdio: 'ignore',
    detached: true,
  });
  t.after(async () => {
    await stopApp(app);
    await rm(work, { recursive: true, force: true });
    await rm(project, { recursive: true, force: true });
  });
  const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
  t.after(() => browser.close().catch(() => undefined));
  const page = await waitFor(
    async () =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((candidate) => candidate.url().startsWith('http') && !candidate.url().includes('canvas.html')),
    'Studio window',
  );
  await page.setViewportSize({ width: 2400, height: 1400 });
  const canvas = () => page.frames().find((candidate) => candidate.url().includes('canvas.html'));
  const painted = async (device) => {
    return readFirstInFrame(
      canvas(),
      `[data-frame-id="page:${device}"][data-ready] .marke`,
      (node) => {
        const style = getComputedStyle(node);
        return `${node.textContent} ${style.color} ${style.fontSize} ${getComputedStyle(node.closest('header')).paddingTop}`;
      },
      undefined,
      { timeout: 15_000 },
    );
  };
  const seen = [];
  const look = async (step, title) => {
    const { text } = PRODUCTS.find((product) => product.title === title);
    await waitFor(async () => (await painted('desktop')).startsWith(text), `${step}: ${title} on the canvas`);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    for (const device of DEVICES) seen.push(`${step} ${device}: ${await painted(device)}`);
    if (shotDir)
      for (const device of DEVICES)
        await canvas()
          .locator(`[data-frame-box="page:${device}"]`)
          .screenshot({ path: join(shotDir, `${step}-${device}.png`) });
  };
  const pick = async (title) => {
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: new RegExp(title, 'u') })
      .first()
      .click();
    const start = page.getByText('Startseite', { exact: true }).first();
    await start.click({ timeout: 30_000 });
  };
  await pick('Laden');
  await look('1-laden', 'Laden');
  await pick('Verein');
  await look('2-verein', 'Verein');
  await pick('Laden');
  await look('3-laden', 'Laden');
  await writeFile(
    join(design, 'laden/elements/kopf/kopf.css'),
    PRODUCTS[0].css.replace('220, 0, 0', '0, 150, 0').replace('48px', '32px'),
  );
  await new Promise((resolve) => setTimeout(resolve, 6000));
  await look('4-laden-live', 'Laden');
  await pick('Verein');
  await look('5-verein-after-edit', 'Verein');

  const own = 'Ladenkopf rgb(220, 0, 0) 48px 40px';
  const other = 'Vereinskopf rgb(0, 120, 255) 20px 8px';
  const edited = 'Ladenkopf rgb(0, 150, 0) 32px 40px';
  const expected = {
    '1-laden': own,
    '2-verein': other,
    '3-laden': own,
    '4-laden-live': edited,
    '5-verein-after-edit': other,
  };
  assert.deepEqual(
    seen,
    Object.entries(expected).flatMap(([step, look]) => DEVICES.map((device) => `${step} ${device}: ${look}`)),
  );
});
