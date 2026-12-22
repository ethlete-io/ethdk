import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';

const project = copyOfCase('STUDIO_V3_PLACEHOLDER_CASE', 'studio-v3-placeholder-colour-');
after(() => rmSync(project, { recursive: true, force: true }));
const shot = process.env['STUDIO_V3_PLACEHOLDER_SHOT'];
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

test(
  'the real Tomflix start page draws each placeholder asset in its own colour and in its format',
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
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      const root = await waitFor(async () => {
        const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html')) ?? page.mainFrame();

        return (await frame.locator('[data-frame-id="page:desktop"] [data-image-state="placeholder"]').count()) > 5
          ? frame
          : null;
      }, 'placeholders');
      await page.waitForTimeout(1500);

      const placeholders = await root.evaluate(() => {
        const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const rgbOf = (colour) => {
          paint.clearRect(0, 0, 1, 1);
          paint.fillStyle = colour;
          paint.fillRect(0, 0, 1, 1);

          return [...paint.getImageData(0, 0, 1, 1).data.slice(0, 3)];
        };

        return [...document.querySelectorAll('[data-frame-id="page:desktop"] [data-image-state="placeholder"]')]
          .map((element) => {
            const image = element.matches('img') ? element : element.querySelector('img');
            const svg = decodeURIComponent(image?.getAttribute('src')?.split(',')[1] ?? '');
            const stop = /stop-color="([^"]*)"/.exec(svg)?.[1] ?? '';
            const [, across, down] = /width="(\d+)" height="(\d+)"/.exec(svg) ?? [];
            const box = element.getBoundingClientRect();

            return {
              asset: element.getAttribute('data-image'),
              aspect: [Number(across), Number(down)],
              rgb: rgbOf(stop),
              width: box.width,
              height: box.height,
              texts: (svg.match(/<text /gu) ?? []).length,
            };
          })
          .filter((placeholder) => placeholder.width > 4 && placeholder.height > 4);
      });
      console.log(JSON.stringify([...new Map(placeholders.map((one) => [one.asset, one])).values()]));

      const colourOf = new Map();
      for (const placeholder of placeholders) {
        const [r, g, b] = placeholder.rgb;
        assert.ok(
          Math.max(r, g, b) - Math.min(r, g, b) >= 40,
          `${placeholder.asset} is coloured, not grey: ${r} ${g} ${b}`,
        );
        const [across, down] = placeholder.aspect;
        assert.ok(
          Math.abs(placeholder.width / placeholder.height - across / down) < 0.03 * (across / down),
          `${placeholder.asset} keeps its format ${across}:${down}: ${placeholder.width} x ${placeholder.height}`,
        );
        const seen = colourOf.get(placeholder.asset);
        if (seen) assert.deepEqual(placeholder.rgb, seen, `${placeholder.asset} keeps one colour`);
        colourOf.set(placeholder.asset, placeholder.rgb);
        assert.ok(placeholder.texts <= 1, `${placeholder.asset}: at most one label in the picture`);
      }
      const colours = new Set([...colourOf.values()].map((rgb) => rgb.join(' ')));
      assert.equal(colours.size, colourOf.size, 'each asset has its own colour');
      assert.ok(colourOf.size >= 5, `the page shows its assets: ${[...colourOf.keys()]}`);

      if (shot) {
        await page.keyboard.press('Shift+Digit1');
        await page.waitForTimeout(1200);
        await page.screenshot({ path: shot });
      }
    } finally {
      await browser.close().catch(() => undefined);
      await stopApp(app);
    }
  },
);

test('each placeholder of the start page shows one small label in a corner', {
  skip: 'B2023b: a split page draws an image placeholder without its label',
});
