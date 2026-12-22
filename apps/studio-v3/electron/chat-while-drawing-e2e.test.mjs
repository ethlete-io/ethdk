import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { leftoverRoundCase } from './fixtures/leftover-round.mjs';
import { stopApp } from './fixtures/stop-app.mjs';

const shots = process.env['STUDIO_V3_CHAT_SHOTS'];
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));

const waitFor = async (check, what, ms = 120_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

test(
  'the person can send while the agent plans and while its workers draw, and the fault line names the fault',
  { timeout: 300_000 },
  async (t) => {
    const product = await leftoverRoundCase({ gated: true });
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
    const send = page.getByRole('button', { name: 'Senden', exact: true });
    const say = async (text) => {
      await input.fill(text);
      await send.click({ timeout: 10_000 });
      await page.locator('et-chat-panel').getByText(text, { exact: true }).waitFor({ timeout: 10_000 });
    };
    const received = async (text) => (await product.turns()).filter((turn) => turn.text.includes(text)).length;
    const shot = async (name) => {
      if (!shots) return;
      await mkdir(shots, { recursive: true });
      await page.screenshot({ path: join(shots, `${name}.png`) });
    };

    await say('Zeichne die Startseite.');
    await waitFor(() => received('answer with only this JSON'), 'the planning turn');
    await say('Die Farben gefallen mir.');
    await page.waitForTimeout(1_500);
    assert.equal(await received('Die Farben gefallen mir.'), 0, 'held while the planning turn is open');
    await product.openGate('brief');
    await waitFor(() => received('Die Farben gefallen mir.'), 'the held message');
    await waitFor(async () => (await product.turns()).filter((turn) => turn.worker).length === 2, 'two workers');

    await say('Welcher gefällt dir am besten?');
    await waitFor(() => received('Welcher gefällt dir am besten?'), 'delivered while the workers draw');
    await page.locator('et-chat-panel').getByText('Gut.', { exact: true }).nth(1).waitFor({ timeout: 30_000 });
    await page.locator('et-chat-panel et-accordion').first().waitFor({ timeout: 10_000 });
    const drawing = await page.locator('et-chat-panel et-accordion').allInnerTexts();
    assert.match(drawing.join('\n'), /Das nächste Training zuerst\./u);
    assert.doesNotMatch(drawing.join('\n'), /Für Mitglieder, die schnell/u);
    await shot('message-while-drawing');

    await product.openGate('draw');
    await page
      .getByText('Die Variante „Auf dem Platz“ hat noch einen Fehler: das Icon „wimpel“')
      .waitFor({ timeout: 180_000 });
    await shot('fault-line');
    assert.equal(await received('answer with only this JSON'), 1, 'the later messages ask for no second round');
  },
);
