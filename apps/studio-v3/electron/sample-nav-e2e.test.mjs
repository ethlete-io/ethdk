import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';

const port = Number(process.env['STUDIO_V3_PORT'] ?? 4653);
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
  const app = spawn('node', [headless, `--remote-debugging-port=${port + 1000}`], {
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
  const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${port + 1000}`), 'CDP');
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

  return page;
};

test(
  'the sample page shows the brief words as navigation, with no filler and no icon',
  { timeout: 240_000 },
  async (t) => {
    const page = await openStudio(t);

    const canvas = page.frameLocator('iframe').first();
    const first = canvas.getByText('Zutaten', { exact: true }).first();
    await first.waitFor({ state: 'attached', timeout: 60_000 });
    const navigation = first.locator('..');
    assert.deepEqual(await navigation.locator('> span').allTextContents(), ['Zutaten', 'Verpackung', 'Geschichte']);
    assert.equal(await navigation.locator('span span').count(), 0);
    assert.equal(await canvas.getByText('Angebot').count(), 0);
    if (process.env['SHOT']) await page.screenshot({ path: process.env['SHOT'] });
  },
);
