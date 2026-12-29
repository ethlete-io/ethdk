import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const DRAWINGS = 'pages/start/page.drawings.html';
const CASES = [
  {
    name: 'shop',
    files: {
      ...SHOP,
      [DRAWINGS]: `<page data-drawing="Ohne Sorten"><aside studio-element-filter [sorten]="[]"></aside></page>
<page data-drawing="Eine Sorte"><aside studio-element-filter [sorten]="[{ name: 'Huila', preis: 14 }]"></aside></page>`,
    },
    sections: ['filter', 'regal'],
    label: 'Filter',
  },
  {
    name: 'club',
    files: {
      ...CLUB,
      [DRAWINGS]: '<page data-drawing="Spielfrei"><section studio-element-spieltag [spiele]="[]"></section></page>',
    },
    sections: ['spieltag', 'verein'],
    label: 'Spieltag',
  },
];
const FRAME = '[data-frame-box="page:desktop"]';

/** Counts per frame each new element of the section `key`: a frame that mounts again draws another one, a piece that only moves stays the same one. */
const countMounts = (key) => {
  const wanted = `[data-section="${key}"]`;
  const seen = new WeakSet(document.querySelectorAll(wanted));
  window.mounts = {};
  new MutationObserver((changes) => {
    for (const added of changes.flatMap(({ addedNodes }) => [...addedNodes])) {
      if (added.nodeType !== Node.ELEMENT_NODE) continue;
      for (const one of [added, ...added.querySelectorAll(wanted)]) {
        const frame = one.matches(wanted) && !seen.has(one) && one.closest('[data-frame-box]')?.dataset.frameBox;
        if (!frame) continue;
        seen.add(one);
        window.mounts[frame] = (window.mounts[frame] ?? 0) + 1;
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
};

for (const { name, files, sections, label } of CASES)
  test(`${name}: a drop mounts each frame of the page once`, { timeout: 300_000 }, async (t) => {
    const { page, canvas, product, shot } = await openProduct(t, files);
    const [dragged, other] = sections;
    const sectionIn = (frame, key) => canvas().locator(`${frame} [data-section="${key}"]`).first();
    const framesWith = () =>
      canvas()
        .locator(`[data-frame-box]:has([data-section="${dragged}"])`)
        .evaluateAll((frames) => frames.map((frame) => frame.dataset.frameBox).sort());
    const orderIn = async (frame) =>
      (
        await canvas()
          .locator(`[data-frame-box="${frame}"] [data-section]`)
          .evaluateAll((all) => all.map((one) => one.dataset.section))
      ).filter((key) => sections.includes(key));
    const views = files[DRAWINGS].split('\n').length + 1;
    await waitFor(async () => (await framesWith()).length === views * 2, 'every frame is drawn', 90_000);
    await page.waitForTimeout(3000);
    const frames = await framesWith();
    await page
      .locator('et-tree[aria-label="Aufbau"] .et-tree-node-label')
      .filter({ has: page.locator(`[title="${label}"]`) })
      .first()
      .click();
    await page.waitForTimeout(2000);
    await canvas().evaluate(countMounts, dragged);

    for (const [turn, wanted] of [
      [other, dragged],
      [dragged, other],
    ].entries()) {
      const isBack = turn === 1;
      const [from, to] = await Promise.all([dragged, other].map((key) => sectionIn(FRAME, key).boundingBox()));
      const beyond = isBack ? -0.3 : 0.3;
      await canvas().evaluate(() => (window.mounts = {}));
      await page.mouse.move(from.x + from.width / 2, from.y + 20);
      await page.mouse.down();
      await page.mouse.move(to.x + to.width * (0.5 + beyond), to.y + to.height * (0.5 + beyond), { steps: 15 });
      await page.waitForTimeout(700);
      await shot(`drop-mounts-${name}-${turn}-held`);
      await page.mouse.up();
      const html = () => readFile(join(product, 'pages/start/page.html'), 'utf8');
      await waitFor(async () => {
        const text = await html();

        return text.indexOf(`data-section="${wanted[0]}"`) < text.indexOf(`data-section="${wanted[1]}"`);
      }, `drop ${turn} is written`);
      await waitFor(async () => {
        const orders = await Promise.all(frames.map(orderIn));

        return orders.every((order) => order.join() === wanted.join());
      }, 'every frame shows the new order');
      const mounts = () => canvas().evaluate(() => window.mounts);
      await waitFor(async () => Object.keys(await mounts()).length === frames.length, 'every frame is mounted');
      await page.waitForTimeout(6000);
      await shot(`drop-mounts-${name}-${turn}-after`);
      t.diagnostic(JSON.stringify(await mounts()));
      assert.deepEqual(await mounts(), Object.fromEntries(frames.map((frame) => [frame, 1])));
    }
  });
