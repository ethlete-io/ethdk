import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { leftoverRoundCase } from './fixtures/leftover-round.mjs';
import { stopApp } from './fixtures/stop-app.mjs';

const shots = process.env['STUDIO_V3_ROUND_LEFTOVER_SHOTS'];
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));

const waitFor = async (check, what, ms = 120_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

test(
  'a drawn round with a finding left after the repair takes a comment and "Übernehmen"',
  { timeout: 300_000 },
  async (t) => {
    const product = await leftoverRoundCase();
    const cdpPort = await freePort();
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        PATH: `${product.bin}:${dirname(process.execPath)}:${process.env.PATH}`,
        XDG_CONFIG_HOME: join(product.dir, 'config'),
        CLAUDE_CONFIG_DIR: join(product.dir, 'claude-config'),
        CODEX_HOME: join(product.dir, 'codex-config'),
        STUDIO_V3_PROJECT: product.project,
        STUDIO_V3_PORT: String(await appPort('STUDIO_V3_PORT')),
      },
      stdio: 'ignore',
      detached: true,
    });
    t.after(async () => {
      await stopApp(app);
      await product.remove();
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
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page.locator('et-select-option').filter({ hasText: 'Verein' }).first().click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const input = page.locator('et-chat-panel textarea').last();
    await input.fill('Zeichne die Startseite.');
    await input.press('Enter');
    await page.getByText('Aufbauten für die Startseite:').first().waitFor({ timeout: 180_000 });
    await waitFor(async () => (await page.locator('[data-in-work]').count()) === 0, 'no variant is in Arbeit', 20_000);

    const root = page.frames().find((candidate) => candidate.url().includes('canvas.html'));
    const box = await waitFor(() => root.locator('[data-frame-box="r1:platz:desktop"]').boundingBox(), 'the variant');
    const at = { x: box.x + box.width * 0.3, y: box.y + Math.min(box.height * 0.5, 200) };
    await page.getByRole('button', { name: 'Kommentar (C)' }).click();
    await page.mouse.click(at.x, at.y);
    const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
    await field.fill('Die Trainingszeiten größer.');
    if (shots) await page.screenshot({ path: join(shots, 'leftover-comment.png') });
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await field.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Bewegen (V)' }).click();
    await page.locator('[data-chip="r1:platz:desktop"] [role="button"]').click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click({ timeout: 15_000 });
    await waitFor(async () => existsSync(join(product.folder, 'pages', 'start', 'page.json')), 'the pick', 30_000);
    if (shots) await page.screenshot({ path: join(shots, 'leftover-picked.png') });
    assert.ok(!(await product.turns()).some(({ text }) => text.includes('Korrigiere die Runden-Dateien')));
  },
);
