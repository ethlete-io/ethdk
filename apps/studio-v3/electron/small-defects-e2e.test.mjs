import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';

const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const openStudio = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-small-defects-'));
  const project = join(dir, 'project');
  for (const [id, name] of [
    ['alpha', 'Alpha'],
    ['beta', 'Beta'],
  ]) {
    await mkdir(join(project, '.ethlete', 'design', id, 'start'), { recursive: true });
    await writeFile(join(project, '.ethlete', 'design', id, 'product.json'), JSON.stringify({ name }));
  }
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

  return page;
};

test('a project without a stored product opens on its first product', { timeout: 240_000 }, async (t) => {
  const page = await openStudio(t);

  const select = page.locator('et-select').first();
  await waitFor(
    async () => /Alpha/.test((await select.locator('.et-select-value').textContent({ timeout: 2000 })) ?? ''),
    'first product selected',
    30_000,
  );
});

test('Escape closes the agent settings from their input', { timeout: 240_000 }, async (t) => {
  const page = await openStudio(t);
  await page.getByRole('button', { name: 'Agent-Einstellungen' }).click();
  const input = page.locator('et-form-field input').first();
  await input.focus();
  await page.keyboard.press('Escape');
  await waitFor(
    async () =>
      (await page.getByRole('button', { name: 'Agent-Einstellungen' }).getAttribute('aria-expanded')) === 'false',
    'settings closed by Escape',
    10_000,
  );
  assert.equal(await page.locator('et-form-field input').count(), 0);
});
