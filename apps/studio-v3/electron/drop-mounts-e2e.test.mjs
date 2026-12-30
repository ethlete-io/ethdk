import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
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

const HELD_CASES = [
  { name: 'shop', files: SHOP, sections: ['filter', 'regal'], label: 'Filter' },
  { name: 'club', files: CLUB, sections: ['verein', 'spieltag'], label: 'Verein' },
];

const slowDrop = () => {
  const send = MessagePort.prototype.postMessage;
  MessagePort.prototype.postMessage = function (...args) {
    if (args[0]?.input?.type !== 'piece-drop') return send.apply(this, args);
    MessagePort.prototype.postMessage = send;
    setTimeout(() => send.apply(this, args), 2000);
  };
};

for (const { name, files, sections, label } of HELD_CASES)
  test(
    `${name}: a change held by the pointer and a new order mount each frame once`,
    { timeout: 300_000 },
    async (t) => {
      const [dragged, other] = sections;
      const source = `elements/${other}/${other}.component.ts`;
      const markup = `elements/${other}/${other}.html`;
      const { page, canvas, product } = await openProduct(t, {
        ...files,
        [source]: files[source].replace('{', "{ protected readonly stand = 'Klasse 0';"),
        [markup]: `${files[markup]}<em>{{ stand }}</em>`,
      });
      const sectionIn = (key) => canvas().locator(`${FRAME} [data-section="${key}"]`).first();
      const orderNow = async () => {
        const text = await readFile(join(product, 'pages/start/page.html'), 'utf8');

        return sections
          .toSorted((a, b) => text.indexOf(`data-section="${a}"`) - text.indexOf(`data-section="${b}"`))
          .join();
      };
      const shows = (stand) =>
        waitFor(
          async () => {
            const all = await canvas()
              .locator(`[data-frame-box] [data-section="${other}"] > em`)
              .evaluateAll((ones) => ones.map((one) => one.textContent));

            return all.length === 2 && all.every((text) => text === `Klasse ${stand}`);
          },
          `every frame shows class ${stand}`,
          90_000,
        );
      const change = async (stand) => {
        const text = await readFile(join(product, source), 'utf8');
        await writeFile(join(product, source), text.replace(/Klasse \d/u, `Klasse ${stand}`));
        await page.waitForTimeout(2500);
      };
      const pull = async () => {
        const isFirst = (await orderNow()).startsWith(dragged);
        const [from, to] = await Promise.all(sections.map((key) => sectionIn(key).boundingBox()));
        const share = isFirst ? 0.8 : 0.2;
        await page.mouse.move(from.x + from.width / 2, from.y + 20);
        await page.mouse.down();
        await page.mouse.move(to.x + to.width * share, to.y + to.height * share, { steps: 15 });
        await page.waitForTimeout(500);
      };
      await shows(0);
      await page.waitForTimeout(3000);
      await page
        .locator('et-tree[aria-label="Aufbau"] .et-tree-node-label')
        .filter({ has: page.locator(`[title="${label}"]`) })
        .first()
        .click();
      await page.waitForTimeout(1500);
      await canvas().evaluate(countMounts, dragged);

      for (const [index, [what, act]] of [
        ['a drop', pull],
        [
          'a drop with a slow write',
          async () => {
            await canvas().evaluate(slowDrop);
            await pull();
          },
        ],
      ].entries())
        await t.test(what, async () => {
          const before = await orderNow();
          await act();
          await change(index + 1);
          await canvas().evaluate(() => (window.mounts = {}));
          await page.mouse.up();
          await waitFor(async () => (await orderNow()) !== before, 'the new order is written');
          await shows(index + 1);
          await page.waitForTimeout(3000);
          const mounts = await canvas().evaluate(() => window.mounts);
          t.diagnostic(`${what}: ${JSON.stringify(mounts)}`);
          const orders = await canvas()
            .locator('[data-frame-box]')
            .evaluateAll(
              (boxes, keys) =>
                boxes.map((box) =>
                  [...box.querySelectorAll('[data-section]')]
                    .map((one) => one.dataset.section)
                    .filter((key) => keys.includes(key))
                    .join(),
                ),
              sections,
            );
          assert.deepEqual([...new Set(orders)], [await orderNow()]);
          assert.deepEqual(mounts, { 'page:desktop': 1, 'page:phone': 1 });
        });
    },
  );
