import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const VIEWS = 9;
const PAN = 600;
const drawingsOf = (html) =>
  Array.from(
    { length: VIEWS - 1 },
    (_, index) => `<page data-drawing="Ansicht ${index + 1}">${html(index)}</page>`,
  ).join('\n');
const CASES = [
  {
    name: 'shop',
    files: {
      ...SHOP,
      'pages/start/page.drawings.html': drawingsOf(
        (index) =>
          `<aside studio-element-filter [sorten]="[${"{ name: 'Huila', preis: 14 },".repeat(index % 2)}]"></aside>`,
      ),
    },
    sections: ['filter', 'regal'],
    label: 'Filter',
  },
  {
    name: 'club',
    files: {
      ...CLUB,
      'pages/start/page.drawings.html': drawingsOf(
        (index) =>
          `<section studio-element-spieltag [spiele]="[${"{ gast: 'Ost', heim: true },".repeat(index % 2)}]"></section>`,
      ),
    },
    sections: ['spieltag', 'verein'],
    label: 'Spieltag',
  },
];

/** Notes after each paint which frames are in sight, which of them show an old order, and which boxes overlap. */
const watchPaints = ({ sections, wanted }) => {
  const orderOf = (box) =>
    [...box.querySelectorAll('[data-section]')]
      .map((one) => one.dataset.section)
      .filter((key) => sections.includes(key))
      .join();
  const isInSight = ({ left, top, right, bottom }) => right > 0 && bottom > 0 && left < innerWidth && top < innerHeight;
  const seen = { changedAt: {}, enteredAt: {}, inSightAtFirst: null, staleInSight: [], cameLate: [], overlaps: [] };
  window.seenPaints = seen;
  let isStopped = false;
  window.stopPaints = () => (isStopped = true);
  let paint = 0;
  const { port1, port2 } = new MessageChannel();
  const note = () => {
    paint++;
    const frames = [...document.querySelectorAll('[data-frame-box]')].map((box) => ({
      id: box.dataset.frameBox,
      rect: box.getBoundingClientRect(),
      isNew: orderOf(box) === wanted,
    }));
    const isStarted = frames.some(({ id, isNew }) => id === 'page:phone' && isNew);
    if (isStarted) {
      const inSight = frames.filter(({ rect }) => isInSight(rect)).map(({ id }) => id);
      seen.inSightAtFirst ??= inSight;
      for (const id of inSight) seen.enteredAt[id] ??= paint;
      for (const { id, isNew } of frames) {
        if (isNew) seen.changedAt[id] ??= paint;
        else if (inSight.includes(id)) seen.staleInSight.push(id);
        else if (!seen.cameLate.includes(id)) seen.cameLate.push(id);
      }
      for (const [index, one] of frames.entries())
        for (const other of frames.slice(index + 1))
          if (
            Math.min(one.rect.right, other.rect.right) - Math.max(one.rect.left, other.rect.left) > 1 &&
            Math.min(one.rect.bottom, other.rect.bottom) - Math.max(one.rect.top, other.rect.top) > 1
          )
            seen.overlaps.push(`${one.id} ${other.id}`);
    }
    if (!isStopped) requestAnimationFrame(() => port2.postMessage(null));
  };
  port1.onmessage = note;
  port2.postMessage(null);
};

for (const { name, files, sections, label } of CASES)
  test(
    `${name}: after a drop the frames in sight are done first, and one scrolled into sight is never seen old`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, shot } = await openProduct(t, files);
      const [dragged, other] = sections;
      const boxes = () =>
        canvas()
          .locator(`[data-frame-box]:has([data-section="${dragged}"])`)
          .evaluateAll((all) =>
            all.map((box) => {
              const { x, y, width, height } = box.getBoundingClientRect();

              return [box.dataset.frameBox, ...[x, y, width, height].map(Math.round)];
            }),
          );
      await waitFor(async () => (await boxes()).length === VIEWS * 2, 'every frame is drawn', 90_000);
      await page.waitForTimeout(3000);
      await page
        .locator('et-tree[aria-label="Aufbau"] .et-tree-node-label')
        .filter({ has: page.locator(`[title="${label}"]`) })
        .first()
        .click();
      await page.waitForTimeout(2000);
      const atStart = await boxes();
      const pan = async (down) => {
        const { x, y, width, height } = await page.locator('iframe[src*="canvas.html"]').first().boundingBox();
        const [left, top] = [x + width * 0.9, y + height / 2];
        await page.mouse.move(left, top - down / 2);
        await page.mouse.down({ button: 'middle' });
        await page.mouse.move(left, top + down / 2);
        await page.mouse.up({ button: 'middle' });
      };
      const drop = async ({ wanted, beyond, scrolls }) => {
        const boxOf = (key) =>
          canvas().locator(`[data-frame-box="page:desktop"] [data-section="${key}"]`).first().boundingBox();
        const [from, to] = [await boxOf(dragged), await boxOf(other)];
        await canvas().evaluate(watchPaints, { sections, wanted: wanted.join() });
        await page.mouse.move(from.x + from.width / 2, from.y + 20);
        await page.mouse.down();
        await page.mouse.move(to.x + to.width * (0.5 + beyond), to.y + to.height * (0.5 + beyond), { steps: 15 });
        await page.waitForTimeout(700);
        await page.mouse.up();
        await waitFor(() => canvas().evaluate(() => !!window.seenPaints.inSightAtFirst), 'the first frame is new');
        if (scrolls) await pan(-PAN);
        await waitFor(
          () => canvas().evaluate((count) => Object.keys(window.seenPaints.changedAt).length === count, VIEWS * 2),
          'every frame is new',
        );
        if (scrolls) await pan(PAN);
        await page.waitForTimeout(3000);
        await shot(`late-frames-${name}-${scrolls ? 'scrolled' : 'still'}`);

        return canvas().evaluate(() => {
          window.stopPaints();

          return window.seenPaints;
        });
      };
      for (const turn of [
        { wanted: [other, dragged], beyond: 0.3, scrolls: false },
        { wanted: [dragged, other], beyond: -0.3, scrolls: true },
      ]) {
        const seen = await drop(turn);
        t.diagnostic(JSON.stringify(seen));
        const { inSightAtFirst, changedAt, enteredAt, staleInSight, cameLate, overlaps } = seen;
        const paintsOf = (isShown) =>
          Object.entries(changedAt).flatMap(([id, at]) => (inSightAtFirst.includes(id) === isShown ? [at] : []));
        assert.ok(cameLate.length > 0, 'no frame out of sight waited');
        assert.ok(Math.max(...paintsOf(true)) < Math.min(...paintsOf(false)), JSON.stringify(changedAt));
        const jumped = cameLate.filter((id) => changedAt[id] === enteredAt[id]);
        assert.equal(jumped.length > 0, turn.scrolls, JSON.stringify({ changedAt, enteredAt }));
        assert.deepEqual(staleInSight, []);
        assert.deepEqual(overlaps, []);
      }
      assert.deepEqual(await boxes(), atStart);
    },
  );
