import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';

const r2Case = fileURLToPath(new URL('./fixtures/cases/r2-tomflix', import.meta.url));
const project = copyOfCase('STUDIO_V3_NAV_CASE', 'studio-v3-current-link-', r2Case);
after(() => rmSync(project, { recursive: true, force: true }));
const shotDir = process.env['STUDIO_V3_NAV_SHOT_DIR'];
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

const activeLinksOf = () => {
  const frame = document.querySelector('[data-frame-id="page:desktop"]');

  return [...frame.querySelectorAll('nav a.is-active')].map((link) => link.textContent.trim());
};

test(
  'on the r2 Tomflix Sammlung page the shared header marks Sammlung, on the start page Start',
  { timeout: 240_000 },
  async () => {
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: { ...process.env, STUDIO_V3_PROJECT: project, STUDIO_V3_PORT: String(port) },
      stdio: 'ignore',
      detached: true,
    });
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
    try {
      const page = await waitFor(
        async () =>
          browser
            .contexts()
            .flatMap((context) => context.pages())
            .find((candidate) => candidate.url().startsWith('http')),
        'Studio window',
      );
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.locator('et-select').first().click({ timeout: 90_000 });
      await page
        .locator('et-select-option')
        .filter({ hasText: /tomflix/i })
        .first()
        .click();
      const canvasOf = () =>
        page.frames().find((candidate) => candidate.url().includes('canvas.html')) ?? page.mainFrame();
      const showPage = async (name) => {
        await page.getByText(name, { exact: true }).first().click({ timeout: 30_000 });
        return waitFor(async () => {
          const root = canvasOf();
          const links = await root.evaluate(activeLinksOf);

          return links.length > 0 ? { root, links } : null;
        }, `header of ${name}`);
      };

      const start = await showPage('Startseite');
      assert.deepEqual(start.links, ['Start']);
      const sammlung = await showPage('Sammlung');
      await page.waitForTimeout(1500);
      assert.deepEqual(await sammlung.root.evaluate(activeLinksOf), ['Sammlung']);

      if (shotDir) {
        mkdirSync(shotDir, { recursive: true });
        await sammlung.root
          .locator('[data-frame-id="page:desktop"] header')
          .first()
          .screenshot({ path: `${shotDir}/b1938-2-sammlung-header.png` });
      }
    } finally {
      await browser.close().catch(() => undefined);
      await stopApp(app);
    }
  },
);
