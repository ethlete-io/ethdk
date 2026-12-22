import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { splitCopyOfCase } from './fixtures/split-explorer-case.mjs';

const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url)).replace(/\/$/u, '');
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const canvasCss = readFileSync(new URL('../src/canvas/canvas.css', import.meta.url), 'utf8');

test('the canvas document takes no Studio body text style', () => {
  assert.doesNotMatch(canvasCss, /^(?:html|body)\b[^{]*\{[^}]*line-height/mu);
  assert.match(canvasCss, /html \{\s*font-size: 62\.5%/);
});

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const sectionTexts = (root, section) =>
  root.evaluate((sectionId) => {
    const box = document.querySelector(`[data-frame-id="page:desktop"] [data-section="${sectionId}"]`);
    const leaves = [...box.querySelectorAll('*')].filter(
      (element) =>
        [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim()) &&
        element.getBoundingClientRect().height > 2,
    );
    const read = () => leaves.map((element) => getComputedStyle(element).lineHeight);
    const before = read();
    document.body.style.lineHeight = '7';
    const probe = read();
    document.body.style.lineHeight = '';

    return leaves.map((element, index) => ({
      text: element.textContent.trim().slice(0, 24),
      className: String(element.className),
      fontSize: parseFloat(getComputedStyle(element).fontSize),
      lineHeight: before[index],
      inherited: probe[index] !== before[index],
    }));
  }, section);

test(
  'the real page: section text keeps its own line-height, a frame is the viewport, zoom, section pick and pin hit the section',
  { timeout: 240_000 },
  async () => {
    const copy = await splitCopyOfCase('STUDIO_V3_CANVAS_CASE', 'studio-v3-canvas-frame-');
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: { ...process.env, STUDIO_V3_PROJECT: copy, STUDIO_V3_PORT: String(port) },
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
      await page.setViewportSize({ width: 1504, height: 900 });
      await page.locator('et-select').first().click({ timeout: 90_000 });
      await page
        .locator('et-select-option')
        .filter({ hasText: /tomflix/i })
        .first()
        .click();
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      const root = await waitFor(async () => {
        const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html')) ?? page.mainFrame();

        return (await frame.locator('[data-frame-id="page:desktop"] [data-section]').count()) > 3 ? frame : null;
      }, 'page frames');
      await page.waitForTimeout(1500);
      const pageHtml = readFileSync(`${copy}/.ethlete/design/tomflix/pages/start/page.html`, 'utf8');
      const sections = Object.fromEntries(
        [...pageHtml.matchAll(/data-section="([^"]+)" data-name="([^"]+)"/gu)].map(([, id, name]) => [name, id]),
      );
      const filmabend = Object.entries(sections).find(([name]) => /Filmabend/.test(name))?.[1];
      assert.ok(filmabend, `section Für den Filmabend in ${JSON.stringify(sections)}`);

      const viewport = await root.evaluate(async (repoRoot) => {
        const box = document.querySelector('[data-frame-box="page:phone"]');
        const site = box.querySelector('[data-frame-id="page:phone"]');
        const fixed = document.createElement('div');
        fixed.style.cssText = 'position: fixed; right: 0; bottom: 0; width: 20px; height: 20px';
        site.querySelector('[data-section]').append(fixed);
        const frame = box.getBoundingClientRect();
        const pinned = fixed.getBoundingClientRect();
        fixed.remove();
        const sdkRoot = `${location.origin}/@fs${repoRoot}/libs/core/src`;
        const coreUrl = `${sdkRoot}/index.ts`;
        const observerSource = await (await fetch(`${sdkRoot}/lib/providers/breakpoint-observer.ts`)).text();
        const angularUrl = new URL(
          /["']([^"']*deps\/@angular_core\.js[^"']*)["']/u.exec(observerSource)[1],
          location.origin,
        ).href;
        const [sdk, angular] = await Promise.all([import(coreUrl), import(angularUrl)]);
        const observer = angular.runInInjectionContext(window.ng.getInjector(site), () =>
          sdk.injectBreakpointObserver(),
        );

        return {
          inside:
            pinned.right <= frame.right + 0.5 &&
            pinned.bottom <= frame.bottom + 0.5 &&
            pinned.right >= frame.right - 2 &&
            pinned.bottom >= frame.bottom - 2,
          frame: { right: frame.right, bottom: frame.bottom, width: box.clientWidth },
          pinned: { right: pinned.right, bottom: pinned.bottom },
          windowWidth: window.innerWidth,
          xs: observer.isBreakpointMatched({ max: 'xs' }),
          lg: observer.observeBreakpoint({ min: 'lg' })(),
        };
      }, repoRoot);
      console.log(JSON.stringify(viewport));
      assert.ok(viewport.inside, 'a position: fixed element pins to the phone frame corner');
      assert.ok(viewport.windowWidth >= 768, `the canvas window is wider than a phone: ${viewport.windowWidth}`);
      assert.deepEqual([viewport.xs, viewport.lg], [true, false], 'the phone frame answers xs from its width');

      const texts = (await Promise.all(Object.values(sections).map((id) => sectionTexts(root, id)))).flat();
      const measured = texts.filter((text) => /\b(kurz|meta|link|satz)\b/.test(text.className));
      console.log(JSON.stringify(measured.slice(0, 12)));
      assert.ok(measured.length >= 4, 'measured .kurz .meta .link .satz');
      const wrong = texts.filter(
        (text) => text.inherited && Math.abs(parseFloat(text.lineHeight) - 1.5 * text.fontSize) > 0.5,
      );
      assert.deepEqual(wrong, [], 'inherited line-height is 1.5 x the font size');

      const frameBox = () => root.locator('[data-frame-id="page:desktop"]').boundingBox();
      const before = await frameBox();
      await page.getByRole('button', { name: 'Vergrößern' }).click();
      await page.waitForTimeout(600);
      const after = await frameBox();
      assert.ok(Math.abs(after.width / before.width - 1.25) < 0.02, `zoom 1.25: ${before.width} -> ${after.width}`);
      const chip = await page.locator('[data-chip="page:desktop"]').boundingBox();
      assert.ok(Math.abs(chip.x - after.x) < 3, `chip ${chip.x} sits on the frame ${after.x}`);

      await page.keyboard.press('Shift+Digit1');
      await page.waitForTimeout(800);
      const target = root.locator(`[data-frame-id="page:desktop"] [data-section="${filmabend}"] .meta`).first();
      const spot = await target.boundingBox();
      const sectionBox = root.locator(`[data-frame-id="page:desktop"] [data-section="${filmabend}"]`);
      await page.mouse.click(spot.x + 4, spot.y + spot.height / 2);
      const outline = root.locator('[data-frame-box="page:desktop"] .outline-4');
      await waitFor(
        async () => {
          const [marked, held] = [await outline.boundingBox({ timeout: 500 }), await sectionBox.boundingBox()];

          return Math.abs(marked.y - held.y) < 2 && Math.abs(marked.height - held.height) < 2;
        },
        'section picked',
        10_000,
      );

      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      const at = { x: spot.x + 6, y: spot.y + spot.height / 2 };
      await page.mouse.click(at.x, at.y);
      const label = await page.locator('et-canvas .w-80 .truncate').first().textContent();
      assert.match(label, /Filmabend/, 'the draft names the section under the click');
      const comment = 'Pin-Test';
      const commentField = page.getByRole('textbox', { name: 'Kommentar', exact: true });
      await commentField.fill(comment);
      await page
        .getByRole('textbox', { name: 'Warum weicht dieses Bauteil vom SDK ab?', exact: true })
        .fill('Die Metadaten stehen kompakt unter dem Filmtitel.');
      const addComment = page.getByRole('button', { name: 'Hinzufügen', exact: true });
      await waitFor(() => addComment.isEnabled(), 'comment is ready to add', 5_000);
      await commentField.press('Enter');
      const pin = await page.locator(`[data-pin][title="${comment}"]`).boundingBox({ timeout: 15_000 });
      assert.ok(pin, 'the saved comment has a visible pin');
      const section = await sectionBox.boundingBox();
      assert.ok(
        Math.abs(pin.x - at.x) < 3 && Math.abs(pin.y + pin.height - at.y) < 3,
        `pin ${JSON.stringify(pin)} at ${JSON.stringify(at)}`,
      );
      assert.ok(at.y > section.y && at.y < section.y + section.height, 'the pin sits in its section');
      if (process.env['STUDIO_V3_CANVAS_SHOT']) {
        await page.keyboard.press('v');
        await page.keyboard.press('Shift+Digit1');
        await page.waitForTimeout(800);
        await page.screenshot({ path: process.env['STUDIO_V3_CANVAS_SHOT'] });
      }
    } finally {
      await browser.close().catch(() => undefined);
      await stopApp(app);
      await rm(copy, { recursive: true, force: true });
    }
  },
);
