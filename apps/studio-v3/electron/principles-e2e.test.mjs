import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';

const project = copyOfCase('STUDIO_V3_PRINCIPLES_CASE', 'studio-v3-principles-');
after(() => rmSync(project, { recursive: true, force: true }));
const shotDir = process.env['STUDIO_V3_PRINCIPLES_SHOTS'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const briefPath = join(project, '.ethlete/design/tomflix/start/brief.json');
const PRINCIPLES = [
  'Der Look bleibt gläsern und modern, auf dunklem Grund.',
  'Die Cover bringen die Farbe, die Oberfläche bleibt neutral.',
  'Wenig Weißraum zwischen den Slidern.',
];
writeFileSync(briefPath, JSON.stringify({ ...JSON.parse(readFileSync(briefPath, 'utf8')), principles: PRINCIPLES }));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

test('the explorer lists the Grundsätze and the person removes one there', { timeout: 240_000 }, async () => {
  const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
    env: { ...process.env, STUDIO_V3_PROJECT: project, STUDIO_V3_PORT: String(port) },
    stdio: 'ignore',
    detached: true,
  });
  const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
  const errors = [];
  try {
    const page = await waitFor(
      async () =>
        browser
          .contexts()
          .flatMap((context) => context.pages())
          .find((candidate) => candidate.url().startsWith('http')),
      'Studio window',
    );
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /tomflix/i })
      .first()
      .click();
    const explorer = page.getByRole('navigation', { name: 'Explorer' });
    await explorer.locator('[data-board-group="grundsaetze"]').click({ timeout: 60_000 });
    await page.locator('[data-principle-list]').waitFor();
    assert.deepEqual(
      await page
        .locator('[data-principle-entry] > span')
        .evaluateAll((nodes) => nodes.map((node) => node.textContent.trim())),
      PRINCIPLES,
    );
    assert.equal(
      await page
        .locator('[data-canvas-header]')
        .innerText()
        .then((text) => text.replace(/\s+/g, ' ').trim()),
      'Tomflix / Grundsätze',
    );
    if (shotDir) await page.screenshot({ path: `${shotDir}/b1956-grundsaetze.png` });

    await page.locator('[data-principle-entry="3"]').getByRole('button', { name: 'Entfernen' }).click();
    await waitFor(async () => (await page.locator('[data-principle-entry]').count()) === 2, 'two left');
    assert.deepEqual(JSON.parse(readFileSync(briefPath, 'utf8')).principles, PRINCIPLES.slice(0, 2));
    await waitFor(
      async () => (await page.getByText('Grundsatz entfernt: „Wenig Weißraum zwischen den Slidern.“').count()) === 1,
      'event line',
    );
    assert.deepEqual(errors, [], 'no console error');
  } finally {
    await browser.close().catch(() => null);
    await stopApp(app);
  }
});
