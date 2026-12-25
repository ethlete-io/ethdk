import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';

const source = fileURLToPath(new URL('./fixtures/b1955-test-5/', import.meta.url));
const shot = process.env['STUDIO_V3_ROUND_IMAGES_SHOT'];
const project = process.env['STUDIO_V3_ROUND_IMAGES_PROJECT'] ?? source;
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const VARIANT = 'kinobuehne';

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const paintedOf = (pictures) =>
  pictures.evaluateAll((images) =>
    images.map((img) => {
      const id = img.className.split(' ').find((name) => name === 'cover' || name === 'poster') ?? img.className;
      const size = { width: img.offsetWidth, height: img.offsetHeight };
      if (!img.complete || !img.naturalWidth) return { id, colors: 0, size };
      const canvas = img.ownerDocument.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      const context = canvas.getContext('2d');
      context.drawImage(img, 0, 0, 16, 16);
      const pixels = context.getImageData(0, 0, 16, 16).data;
      const colors = new Set();
      for (let at = 0; at < pixels.length; at += 4)
        colors.add(`${pixels[at] >> 4},${pixels[at + 1] >> 4},${pixels[at + 2] >> 4}`);

      return { id, colors: colors.size, size };
    }),
  );

test(
  'a layout round of test-5 draws the seeded row images of a free page in its desktop and phone frame',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-round-images-'));
    const copy = join(dir, 'project');
    await cp(project, copy, { recursive: true });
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
    const pageOf = (device) =>
      page
        .frames()
        .find((candidate) => candidate.url().includes('canvas.html'))
        ?.locator(
          `[data-frame-id="r1:${VARIANT}:${device}"] :is([data-free-page], [data-design-host]) [data-free-body]`,
        );
    await waitFor(
      async () => (await pageOf('desktop')?.locator('[data-section="titelbild"]').count()) > 0,
      'round frames',
    );

    let last = null;
    for (const device of ['desktop', 'phone']) {
      const hero = pageOf(device).locator('[data-section="titelbild"] img.cover');
      const posters = pageOf(device).locator('img.poster');
      await waitFor(async () => {
        const all = [...(await paintedOf(hero)), ...(await paintedOf(posters))];
        last = all;

        const painted = all.filter(({ colors }) => colors > 4);

        return all.length > 0 &&
          all.length === painted.length &&
          painted.some(({ id }) => id === 'cover') &&
          painted.filter(({ id }) => id === 'poster').length >= 6
          ? painted
          : null;
      }, `${device}: real pixels in the hero and the poster rows`).catch((error) => {
        throw new Error(`${error.message}: ${JSON.stringify(last?.map(({ id, colors }) => `${id}:${colors}`))}`);
      });
      const boxes = await paintedOf(pageOf(device).locator('img'));
      assert.deepEqual(
        boxes
          .filter(({ size }) => size.width < 8 || size.height < 8)
          .map(({ id, size }) => `${id} ${size.width}x${size.height}`),
        [],
        `${device}: every image box of the round has a visible size`,
      );
    }

    if (shot) {
      for (const device of ['desktop', 'phone']) {
        await page
          .frames()
          .find((candidate) => candidate.url().includes('canvas.html'))
          .locator(`[data-frame-box="r1:${VARIANT}:${device}"]`)
          .screenshot({ path: join(shot, `b1955-${VARIANT}-${device}.png`) });
      }
    }
  },
);
