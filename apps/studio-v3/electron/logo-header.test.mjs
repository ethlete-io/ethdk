import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { splitCopyOfCase } from './fixtures/split-explorer-case.mjs';

const shot = process.env['STUDIO_V3_LOGO_SHOT'];
const port = await appPort('STUDIO_V3_LOGO_PORT');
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

const projectWithLogoClass = async (className) => {
  const project = await splitCopyOfCase('STUDIO_V3_LOGO_CASE', 'studio-v3-logo-header-');
  for (const id of ['kopf', 'fuss']) {
    const file = join(project, '.ethlete/design/tomflix/elements', id, `${id}.html`);
    const html = readFileSync(file, 'utf8');
    assert.ok(html.includes('<studio-logo></studio-logo>'), `${id} holds a logo`);
    if (className) writeFileSync(file, html.replace('<studio-logo>', `<studio-logo class="${className}">`));
  }

  return project;
};

const logosOf = (root, device) =>
  root.evaluate((frameId) => {
    const frame = document.querySelector(`[data-frame-box="${frameId}"]`);
    const scale = frame.getBoundingClientRect().width / frame.offsetWidth;

    return Object.fromEntries(
      ['header', 'footer'].map((tag) => {
        const image = frame.querySelector(`${tag} studio-logo img`);
        const rect = image?.getBoundingClientRect();
        const holder = image?.parentElement;

        return [
          tag,
          image && {
            width: rect.width / scale,
            height: rect.height / scale,
            holder: holder.className,
            holderHeight: holder.getBoundingClientRect().height / scale,
            natural: [image.naturalWidth, image.naturalHeight],
          },
        ];
      }),
    );
  }, `page:${device}`);

for (const [name, className] of [
  ['without a class', ''],
  ['with a height class', 'inline-flex h-10 items-center'],
]) {
  test(`the real page: a logo ${name} has a size in the header and in the footer`, { timeout: 240_000 }, async (t) => {
    const project = await projectWithLogoClass(className);
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: { ...process.env, STUDIO_V3_PROJECT: project, STUDIO_V3_PORT: String(port) },
      stdio: 'ignore',
      detached: true,
    });
    t.after(async () => {
      await stopApp(app);
      rmSync(project, { recursive: true, force: true });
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
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /tomflix/i })
      .first()
      .click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));
      const ready = await Promise.all(
        ['desktop', 'phone'].map((device) =>
          frame.locator(`[data-frame-box="page:${device}"] studio-logo img`).count(),
        ),
      );

      return ready.every((count) => count === 2) ? frame : null;
    }, 'page frames');
    await page.waitForTimeout(1500);

    for (const device of ['desktop', 'phone']) {
      const logos = await logosOf(root, device);
      console.log(JSON.stringify({ device, className, logos }));
      for (const [place, logo] of Object.entries(logos)) {
        assert.ok(logo, `${device}: a ${place} logo`);
        assert.ok(
          logo.width > 20 && logo.height > 8,
          `${device}: ${place} logo is visible: ${logo.width}x${logo.height}`,
        );
      }
      assert.ok(
        Math.abs(logos.header.width / logos.header.height - 4) < 0.05,
        `${device}: the header logo keeps the 160:40 ratio: ${logos.header.width}x${logos.header.height}`,
      );
    }

    if (shot) {
      await page.keyboard.press('Shift+Digit1');
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${shot}-${className ? 'class' : 'plain'}.png` });
    }
  });
}
