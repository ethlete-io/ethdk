import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';

const source = fileURLToPath(new URL('./fixtures/b1955-test-5/', import.meta.url));
const shot = process.env['STUDIO_V3_ROUND_IMAGES_SHOT'];
const project = process.env['STUDIO_V3_ROUND_IMAGES_PROJECT'] ?? source;
const port = Number(process.env['STUDIO_V3_PORT'] ?? 4727);
const cdpPort = port + 1000;
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const VARIANT = 'kinobuehne';

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const paintedOf = (pictures) =>
  pictures.evaluateAll((elements) =>
    elements.map((element) => {
      const img = element.querySelector('img');
      const state = element.getAttribute('data-image-state');
      const shown = img ?? element;
      const size = { width: shown.offsetWidth, height: shown.offsetHeight };
      if (!img?.complete || !img.naturalWidth)
        return { id: element.getAttribute('data-image'), state, colors: 0, size };
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      const context = canvas.getContext('2d');
      context.drawImage(img, 0, 0, 16, 16);
      const pixels = context.getImageData(0, 0, 16, 16).data;
      const colors = new Set();
      for (let at = 0; at < pixels.length; at += 4)
        colors.add(`${pixels[at] >> 4},${pixels[at + 1] >> 4},${pixels[at + 2] >> 4}`);

      return {
        id: element.getAttribute('data-image'),
        state,
        colors: colors.size,
        size,
      };
    }),
  );

test(
  'a layout round of test-5 draws the seeded row images in its desktop and phone frame, not placeholders',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-round-images-'));
    const copy = join(dir, 'project');
    await cp(project, copy, { recursive: true });
    const folder = join(copy, '.ethlete/design/tomflix');
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: copy,
        STUDIO_V3_PORT: String(port),
        STUDIO_V3_RECORD: '',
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
    const frameOf = (device) =>
      page
        .frames()
        .find((candidate) => candidate.url().includes('canvas.html'))
        ?.locator(`[data-frame-box*="${VARIANT}"][data-frame-box*="${device}"]`);
    await waitFor(
      async () => (await frameOf('desktop')?.locator('[data-section-id="titelbild"]').count()) > 0,
      'round frames',
    );

    const rows = (set) => JSON.parse(readFileSync(join(folder, 'data', `${set}.json`), 'utf8')).rows;
    let last = null;
    for (const device of ['desktop', 'phone']) {
      const hero = frameOf(device).locator('[data-section-id="titelbild"] [data-image^="cover-"]');
      const posters = frameOf(device).locator('[data-image^="poster-"]');
      const shown = await waitFor(async () => {
        const all = [...(await paintedOf(hero)), ...(await paintedOf(posters))];
        last = all;

        const painted = all.filter(({ colors }) => colors > 4);

        return all.length > 0 &&
          all.every(({ state }) => state === 'real') &&
          painted.some(({ id }) => id.startsWith('cover-')) &&
          painted.some(({ id }) => id.startsWith('poster-'))
          ? painted
          : null;
      }, `${device}: real pixels in the hero and the poster rows`).catch((error) => {
        throw new Error(
          `${error.message}: ${JSON.stringify(last?.map(({ id, state, colors }) => `${id}:${state}:${colors}`))}`,
        );
      });
      assert.ok(
        shown.some(({ id }) => rows('highlights').some((row) => row.cover === id)),
        `${device}: a hero cover from the highlights rows`,
      );
      assert.ok(
        shown.some(({ id }) => rows('neu-hinzugefuegt').some((row) => row.poster === id)),
        `${device}: a poster from the „Neu hinzugefügt“ rows`,
      );
      const boxes = await paintedOf(frameOf(device).locator('[data-image]'));
      assert.deepEqual(
        boxes
          .filter(({ size }) => size.width < 8 || size.height < 8)
          .map(({ id, size }) => `${id} ${size.width}x${size.height}`),
        [],
        `${device}: every image box of the round has a visible size`,
      );
      assert.equal(
        await frameOf(device).locator('[data-image-state="placeholder"]').count(),
        0,
        `${device}: no image of the round stays a placeholder`,
      );
    }

    if (shot) {
      for (const device of ['desktop', 'phone']) {
        await frameOf(device).screenshot({ path: join(shot, `b1955-${VARIANT}-${device}.png`) });
      }
    }
  },
);
