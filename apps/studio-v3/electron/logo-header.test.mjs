import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';

const project = copyOfCase('STUDIO_V3_LOGO_CASE', 'studio-v3-logo-header-');
after(() => rmSync(project, { recursive: true, force: true }));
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

test('the real page: the logo has a size in the header and in the footer', { timeout: 240_000 }, async () => {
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
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

      return frame && (await frame.locator('[data-frame-id="page:desktop"] [data-section-id]').count()) > 3
        ? frame
        : null;
    }, 'page frames');
    await page.waitForTimeout(1500);

    const logos = await root.evaluate(() =>
      [...document.querySelectorAll('[data-frame-id="page:desktop"] [data-section-id]')]
        .map((section) => {
          const image = section.querySelector('img');
          const rect = image?.getBoundingClientRect();
          const holder = image?.parentElement;

          return image
            ? {
                section: section.querySelector('header, footer')?.tagName ?? section.tagName,
                width: rect.width,
                height: rect.height,
                holder: holder.className,
                holderDisplay: getComputedStyle(holder).display,
                holderHeight: holder.getBoundingClientRect().height,
                natural: [image.naturalWidth, image.naturalHeight],
              }
            : null;
        })
        .filter(Boolean),
    );
    console.log(JSON.stringify(logos));
    const header = logos.find((logo) => logo.section === 'HEADER');
    const footer = logos.find((logo) => logo.section === 'FOOTER');
    assert.ok(header && footer, `a header and a footer logo: ${JSON.stringify(logos)}`);
    assert.ok(header.width > 20 && header.height > 8, `header logo is visible: ${header.width}x${header.height}`);
    assert.ok(footer.width > 20 && footer.height > 8, `footer logo is visible: ${footer.width}x${footer.height}`);
    assert.ok(Math.abs(header.width / header.height - 4) < 0.05, 'the header logo keeps the 160:40 ratio');

    if (shot) {
      await page.keyboard.press('Shift+Digit1');
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${shot}-full.png` });
    }
  } finally {
    await browser.close().catch(() => undefined);
    await stopApp(app);
  }
});
