import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { ICON_NAMES } from './icons.mjs';

const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const openStudio = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-sample-nav-'));
  const project = join(dir, 'project');
  const start = join(project, '.ethlete', 'design', 'product-a', 'start');
  await mkdir(start, { recursive: true });
  await writeFile(
    join(project, '.ethlete', 'design', 'product-a', 'product.json'),
    JSON.stringify({ name: 'Product A' }),
  );
  await cp(new URL('./fixtures/round-1.json', import.meta.url), join(start, 'round-1.json'));
  await cp(new URL('./fixtures/icons-round-1.json', import.meta.url), join(start, 'icons-round-1.json'));
  const adopt = async (fixture, key, folder, file) => {
    const data = JSON.parse(await readFile(new URL(`./fixtures/${fixture}.json`, import.meta.url), 'utf8'));
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, file), JSON.stringify({ round: 1, ...data[key][0] }));
  };
  const foundations = join(project, '.ethlete', 'design', 'product-a', 'foundations');
  await adopt('round-1', 'directions', start, 'direction.json');
  await adopt('colors-round-1', 'palettes', join(foundations, 'colors'), 'colors.json');
  await adopt('typography-round-1', 'pairings', join(foundations, 'typography'), 'typography.json');
  await writeFile(join(start, 'questions.json'), JSON.stringify({ step: 'icons', questions: [] }));
  const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
    env: {
      ...process.env,
      PATH: `${dirname(process.execPath)}:${process.env.PATH}`,
      XDG_CONFIG_HOME: join(dir, 'config'),
      CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
      CODEX_HOME: join(dir, 'codex-config'),
      STUDIO_V3_PROJECT: project,
      STUDIO_V3_PORT: String(port),
    },
    stdio: 'ignore',
    detached: true,
  });
  t.after(async () => {
    await stopApp(app);
    await rm(dir, { recursive: true, force: true });
  });
  const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
  t.after(() => browser.close().catch(() => undefined));
  const page = await waitFor(
    async () =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((candidate) => candidate.url().startsWith('http')),
    'Studio window',
  );
  await page.setViewportSize({ width: 1400, height: 900 });

  return { page, start };
};

test(
  'the Icons step shows each set with every icon by name and no sample page, the Richtung step keeps its navigation',
  { timeout: 240_000 },
  async (t) => {
    const { page, start } = await openStudio(t);

    const canvas = page.frameLocator('iframe').first();
    const sheet = canvas.locator('et-icons-view').first();
    await sheet.waitFor({ state: 'attached', timeout: 60_000 });
    for (const name of ICON_NAMES) assert.ok((await sheet.getByText(name, { exact: true }).count()) === 1, name);
    assert.equal(await canvas.locator('et-direction-site').count(), 0);
    assert.equal(await canvas.getByText('Zutaten').count(), 0);
    if (process.env['SHOT']) await page.screenshot({ path: process.env['SHOT'] });

    await writeFile(join(start, 'questions.json'), JSON.stringify({ step: 'richtung', questions: [] }));
    const first = canvas.getByText('Zutaten', { exact: true }).first();
    await first.waitFor({ state: 'attached', timeout: 60_000 });
    const navigation = first.locator('..');
    assert.deepEqual(await navigation.locator('> span').allTextContents(), ['Zutaten', 'Verpackung', 'Geschichte']);
    assert.equal(await navigation.locator('span span').count(), 0);
    assert.equal(await navigation.locator('[style*="mask"]').count(), 0);
    assert.equal(await canvas.getByText('Angebot').count(), 0);
  },
);
