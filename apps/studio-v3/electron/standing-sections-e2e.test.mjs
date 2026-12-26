import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { inMain } from './fixtures/in-main.mjs';
import { CLUB, element, openProduct, SHOP } from './fixtures/split-canvas.mjs';
import { UNDO_DIR } from './undo.mjs';

const CASES = [
  { id: 'the shop', files: SHOP, row: 'Filter', section: 'filter', next: 'regal' },
  { id: 'the club', files: CLUB, row: 'Spieltag', section: 'spieltag', next: 'verein' },
];

/** Notes in the canvas each order of the two sections that a frame of the page painted. */
const watchOrder = (canvas, ids) =>
  canvas.evaluate((ids) => {
    const seen = [];
    globalThis.paintedOrders = seen;
    const look = () => {
      const now = [...document.querySelectorAll('[data-frame-box="page:desktop"] [data-section]')]
        .filter((section) => ids.includes(section.dataset.section) && section.getClientRects().length)
        .map((section) => section.dataset.section)
        .join();
      if (now !== seen.at(-1)) seen.push(now);
      requestAnimationFrame(look);
    };
    look();
  }, ids);

/** Holds each request `channel` in the main process until `letWrite` is called there: a write that fails at once ends before a frame paints. */
const holdWrites = (channel) => `(() => {
  const handlers = require('electron').ipcMain._invokeHandlers;
  const write = handlers.get('${channel}');
  handlers.set('${channel}', async (...request) => {
    await new Promise((resolve) => (globalThis.letWrite = resolve));
    return write(...request);
  });
})()`;

for (const { id, files, row, section, next } of CASES)
  test(
    `${id}: a direct change paints before its files are written and goes back when they are not`,
    {
      timeout: 240_000,
    },
    async (t) => {
      const inspect = await freePort();
      const { page, canvas, pick, product } = await openProduct(t, files, { args: [`--inspect=${inspect}`] });
      const button = (name) => page.getByRole('button', { name, exact: true });
      const before = `${section},${next}`;
      const after = `${next},${section}`;
      const painted = () => canvas().evaluate(() => globalThis.paintedOrders);
      const shows = async (orders) => {
        const isShown = async () => (await painted()).join(' ') === orders.join(' ') || null;
        await waitFor(isShown, orders.join(' '), 30_000).catch(() => null);
        assert.deepEqual(await painted(), orders);
      };
      await canvas().locator(`[data-frame-box="page:desktop"] [data-section="${next}"]`).waitFor({ timeout: 60_000 });
      await pick(row);
      await button('Nach unten').waitFor();
      await watchOrder(canvas(), [section, next]);

      await button('Nach unten').click();
      await waitFor(async () => (await button('Nach oben').isEnabled()) || null, 'the way back', 30_000);
      await button('Nach oben').click();
      await waitFor(async () => (await button('Nach unten').isEnabled()) || null, 'the page as before', 30_000);
      await page.waitForTimeout(1500);
      assert.deepEqual(await painted(), [before, after, before]);

      const blocked = join(product, UNDO_DIR);
      await rm(blocked, { recursive: true, force: true });
      await writeFile(blocked, '');
      await inMain(inspect, holdWrites('section:move'));
      await inMain(inspect, holdWrites('section:drop'));
      await button('Nach unten').click();
      await shows([before, after, before, after]);
      await inMain(inspect, 'globalThis.letWrite()');
      await shows([before, after, before, after, before]);
      await button('Weglassen').click();
      await shows([before, after, before, after, before, next]);
      await inMain(inspect, 'globalThis.letWrite()');
      await shows([before, after, before, after, before, next, before]);
    },
  );

const THREE = {
  ...CLUB,
  'pages/start/page.html': CLUB['pages/start/page.html'].replace(
    '<nav',
    '<section studio-element-anfahrt data-section="anfahrt" data-name="Anfahrt"></section>\n<nav',
  ),
  ...element('anfahrt', {
    name: 'Anfahrt',
    tag: 'section',
    html: '<h2>Anfahrt</h2><p>Halle 3</p>',
    css: ':host { display: block; padding: 32px; } h2 { margin: 0; font-size: 32px; } p { margin: 0; }',
  }),
};

test(
  'a second click before the first one is read moves the section on, and no older order paints',
  {
    timeout: 240_000,
  },
  async (t) => {
    const { page, canvas, pick, product } = await openProduct(t, THREE);
    const down = page.getByRole('button', { name: 'Nach unten', exact: true });
    const up = page.getByRole('button', { name: 'Nach oben', exact: true });
    await canvas().locator('[data-frame-box="page:desktop"] [data-section="anfahrt"]').waitFor({ timeout: 60_000 });
    await pick('Spieltag');
    await down.waitFor();
    await watchOrder(canvas(), ['spieltag', 'verein', 'anfahrt']);
    await down.evaluate((button) => {
      button.click();
      setTimeout(() => button.click(), 60);
    });
    await waitFor(async () => (await up.isEnabled()) || null, 'the way back', 30_000);
    await page.waitForTimeout(3000);
    const painted = await canvas().evaluate(() => globalThis.paintedOrders);
    assert.deepEqual(painted, ['spieltag,verein,anfahrt', 'verein,spieltag,anfahrt', 'verein,anfahrt,spieltag']);
    const html = await readFile(join(product, 'pages/start/page.html'), 'utf8');
    assert.deepEqual(
      [...html.matchAll(/data-section="(spieltag|verein|anfahrt)"/gu)].map(([, id]) => id),
      ['verein', 'anfahrt', 'spieltag'],
    );
  },
);
