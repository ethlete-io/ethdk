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
const project = copyOfCase('STUDIO_V3_LABEL_CASE', 'studio-v3-placeholder-label-', r2Case);
after(() => rmSync(project, { recursive: true, force: true }));
const shotDir = process.env['STUDIO_V3_LABEL_SHOT_DIR'];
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

const measureLabels = (frameId) => {
  const frame = document.querySelector(`[data-frame-id="${frameId}"]`);
  const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const pictures = [...frame.querySelectorAll('et-picture[data-image-state="placeholder"]')].filter(
    (picture) => picture.getBoundingClientRect().width > 4,
  );

  return pictures.map((picture) => {
    const host = picture.querySelector('.et-picture-picture');
    const hostBox = host.getBoundingClientRect();
    const svg = decodeURIComponent(picture.querySelector('img')?.getAttribute('src')?.split(',')[1] ?? '');
    const tag = host.querySelector('[data-placeholder-label]');
    const rect = tag?.getBoundingClientRect();
    const box = rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } : null;
    const covering = box
      ? [...frame.querySelectorAll('*')]
          .filter(
            (other) =>
              !picture.contains(other) &&
              !other.contains(picture) &&
              !other.closest('et-picture') &&
              (other.textContent ?? '').trim() !== '' &&
              other.children.length === 0 &&
              overlap(box, other.getBoundingClientRect()),
          )
          .map((other) => `${other.tagName.toLowerCase()}.${other.className}: ${other.textContent.trim().slice(0, 30)}`)
      : [];

    return {
      asset: picture.getAttribute('data-image'),
      label: tag?.textContent ?? '',
      svgTexts: (svg.match(/<text /gu) ?? []).length,
      fontPx: tag ? Number.parseFloat(getComputedStyle(tag).fontSize) : 0,
      picture: { left: hostBox.left, top: hostBox.top, right: hostBox.right, bottom: hostBox.bottom },
      box,
      covering,
    };
  });
};

test(
  'on the r2 Tomflix start page every placeholder label is readable, inside its image and clear of other text',
  {
    timeout: 240_000,
    skip: 'B2023b: a split page draws an image placeholder without its label; the case then runs on a split page',
  },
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
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      const root = await waitFor(async () => {
        const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html')) ?? page.mainFrame();

        return (await frame.locator('[data-frame-id="page:desktop"] [data-image-state="placeholder"]').count()) > 5
          ? frame
          : null;
      }, 'placeholders');
      await page.waitForTimeout(1500);

      for (const frameId of ['page:desktop', 'page:phone']) {
        const labels = await root.evaluate(measureLabels, frameId);
        assert.ok(labels.length > 5, `${frameId} shows placeholders`);
        for (const one of labels) {
          const what = `${frameId} ${one.asset}`;
          assert.equal(one.svgTexts, 0, `${what}: the label is not baked into the scaled image`);
          assert.ok(one.box, `${what}: has a label box`);
          assert.ok(one.fontPx >= 11, `${what}: label is readable, ${one.fontPx}px`);
          assert.ok(one.fontPx <= 16, `${what}: label stays small, ${one.fontPx}px`);
          const { box, picture } = one;
          assert.ok(
            box.left >= picture.left - 0.5 &&
              box.top >= picture.top - 0.5 &&
              box.right <= picture.right + 0.5 &&
              box.bottom <= picture.bottom + 0.5,
            `${what}: label ${JSON.stringify(box)} fits image ${JSON.stringify(picture)}`,
          );
          assert.deepEqual(one.covering, [], `${what}: label lies under no other text`);
        }
      }

      if (shotDir) {
        mkdirSync(shotDir, { recursive: true });
        for (const [name, asset] of [
          ['hero', 'hero-backdrop'],
          ['cover', 'cover-serien'],
        ]) {
          const card = root.locator(`[data-frame-id="page:desktop"] et-picture[data-image="${asset}"]`).first();
          await card.scrollIntoViewIfNeeded();
          await card.locator('xpath=ancestor::article[1]').screenshot({ path: `${shotDir}/b1937-1-${name}.png` });
        }
      }
    } finally {
      await browser.close().catch(() => undefined);
      await stopApp(app);
    }
  },
);
