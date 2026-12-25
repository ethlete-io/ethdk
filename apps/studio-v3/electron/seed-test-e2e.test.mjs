import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { seedTest } from './seed-test.mjs';

const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const shot = process.env['STUDIO_V3_SEED_TEST_SHOT'];
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const finished = fileURLToPath(new URL('./fixtures/b1946-test-4/', import.meta.url));
const foundations = fileURLToPath(new URL('./fixtures/b1943-startseite-before-round/', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

test(
  'a project seeded from an earlier test opens Studio at the Startseite before its first round',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-seed-test-'));
    const from = join(dir, 'test-4');
    await cp(finished, from, { recursive: true });
    const product = join(from, '.ethlete', 'design', 'tomflix');
    await cp(foundations, product, { recursive: true });
    await mkdir(join(product, 'pages', 'start', 'layouts-round-1'), { recursive: true });
    await writeFile(join(product, 'start', 'chat.json'), '[{"kind":"user","id":"1","text":"alt"}]');
    const to = join(dir, 'test-5');
    await seedTest({ from, to });

    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        XDG_CONFIG_HOME: join(dir, 'config'),
        STUDIO_V3_PROJECT: to,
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
          .find((candidate) => candidate.url().startsWith('http') && !candidate.url().includes('canvas.html')),
      'Studio window',
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await waitFor(() => page.evaluate(() => !!window.studioV3), 'preload');
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /tomflix/i })
      .first()
      .click();
    await page.waitForTimeout(2000);
    if (shot) await page.screenshot({ path: shot });

    for (const name of ['Logo', 'Startseite'])
      assert.ok(await page.getByText(name, { exact: true }).first().isVisible(), `${name} is listed`);
    assert.ok(await page.getByText('Linse').first().isVisible(), 'the logo is picked');
    for (const later of ['Richtung', 'Farben', 'Schrift', 'Abstände', 'Icons'])
      assert.equal(await page.getByText(later, { exact: true }).count(), 0, `${later} is not listed`);
    const frames = await Promise.all(
      page.frames().map((frame) => frame.locator('[data-frame-id], [data-frame-box]').count()),
    );
    assert.equal(
      frames.reduce((sum, count) => sum + count, 0),
      0,
      'no round and no page frame is on the canvas',
    );
    assert.equal(await page.getByText(/Runde \d/u).count(), 0, 'no round is shown');
    assert.equal(await page.getByText('alt', { exact: true }).count(), 0, 'the old chat is not carried over');
  },
);
