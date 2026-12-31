import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const DRAWN = 8;
const FRAMES = (DRAWN + 1) * 2;
const LAST = `Ansicht ${DRAWN}`;
/** The canvas and Studio paint on their own clocks. */
const LABEL_MS = 150;
const TALL = '.hoch { height: 900px; }';
const caseOf = ({ files, id, section, label, input, row }) => {
  const [html, css] = ['html', 'css'].map((ending) => `elements/${id}/${id}.${ending}`);
  const [name] = input;

  return {
    label,
    section,
    file: html,
    old: files[html],
    grown: `${files[html]}@if (${name}().length === 1) {<p class="hoch">Eins</p>}<p data-new>Neu</p>`,
    files: {
      ...files,
      [css]: `${files[css]} ${TALL}`,
      'pages/start/page.drawings.html': Array.from(
        { length: DRAWN },
        (_, index) => `<page data-drawing="Ansicht ${index + 1}">${row(index % 2)}</page>`,
      ).join('\n'),
    },
  };
};
const CASES = Object.entries({
  shop: caseOf({
    files: SHOP,
    id: 'filter',
    section: 'filter',
    label: 'Filter',
    input: ['sorten'],
    row: (count) =>
      `<aside studio-element-filter [sorten]="[${"{ name: 'Huila', preis: 14 },".repeat(count)}]"></aside>`,
  }),
  club: caseOf({
    files: CLUB,
    id: 'spieltag',
    section: 'spieltag',
    label: 'Spieltag',
    input: ['spiele'],
    row: (count) =>
      `<section studio-element-spieltag [spiele]="[${"{ gast: 'Ost', heim: true },".repeat(count)}]"></section>`,
  }),
});

const watchPaints = (section) => {
  const paints = (window.seenPaints = []);
  const rectOf = (element) => {
    const { x, y, width, height } = element.getBoundingClientRect();

    return [x, y, width, height].map((value) => Math.round(value * 10) / 10);
  };
  let isStopped = false;
  window.stopPaints = () => (isStopped = true);
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => {
    paints.push({
      at: performance.timeOrigin + performance.now(),
      size: [innerWidth, innerHeight],
      frames: [...document.querySelectorAll('[data-frame-box]')].map((box) => ({
        id: box.dataset.frameBox,
        rect: rectOf(box),
        isNew: !!box.querySelector('[data-new]'),
        isScreen: box.hasAttribute('data-screen'),
        marked: [...box.querySelectorAll(`[data-section="${section}"]`)].map(rectOf)[0],
        marks: [...box.querySelectorAll('.outline-et-tone-brand-fill')].map(rectOf),
      })),
    });
    if (!isStopped) requestAnimationFrame(() => port2.postMessage(null));
  };
  port2.postMessage(null);
};
const watchChips = () => {
  const paints = (window.seenChips = []);
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => {
    const { x, y } = document.querySelector('iframe[src*="canvas.html"]').getBoundingClientRect();
    paints.push({
      at: performance.timeOrigin + performance.now(),
      chips: [...document.querySelectorAll('[data-chip]')].map((chip) => {
        const rect = chip.getBoundingClientRect();

        return {
          id: chip.dataset.chip,
          isDrawn: chip.checkVisibility({ visibilityProperty: true }),
          rect: [rect.x - x, rect.y - y, rect.width, rect.height],
        };
      }),
    });
    if (window.seenChips === paints) requestAnimationFrame(() => port2.postMessage(null));
  };
  port2.postMessage(null);
};

const isInSight = ({ rect: [x, y, width, height] }, [w, h]) => x + width > 0 && y + height > 0 && x < w && y < h;
const areOver = ({ rect: [x, y, w, h] }, { rect: [x2, y2, w2, h2] }) =>
  Math.min(x + w, x2 + w2) - Math.max(x, x2) > 1 && Math.min(y + h, y2 + h2) - Math.max(y, y2) > 1;

const readPaints = (paints) => {
  const first = paints.findIndex(({ frames, size }) => frames.some((frame) => frame.isNew && isInSight(frame, size)));
  const from = paints.slice(first);
  const seen = { first: [], stale: [], over: [], waited: {} };
  for (const { at, frames, size } of from) {
    const ms = Math.round(at - from[0].at);
    const screen = frames.find(({ isScreen }) => isScreen);
    const shown = screen ? [screen] : frames.filter((frame) => isInSight(frame, size));
    if (!seen.first.length) seen.first = shown.map(({ id }) => id);
    for (const one of shown) {
      if (one.marked && !one.isNew) seen.stale.push([ms, one.id]);
    }
    for (const { id, isNew } of frames) if (!isNew) seen.waited[id] = ms;
    if (!screen)
      for (const [index, one] of frames.entries())
        for (const other of frames.slice(index + 1)) if (areOver(one, other)) seen.over.push([ms, one.id, other.id]);
  }

  return seen;
};
const labelsOff = (paints, chips) => {
  const off = {};
  let last = null;
  for (const { at, chips: all } of chips) {
    const paint = paints.findLast((one) => one.at <= at);
    if (paint && last)
      for (const {
        id,
        isDrawn,
        rect: [x, y],
      } of all) {
        if (!isDrawn) continue;
        const frame = paint.frames.find((one) => one.id === id);
        if (!frame || !isInSight(frame, paint.size)) continue;
        const gap = [x - frame.rect[0], y - frame.rect[1]].map(Math.round).join();
        off[id] ??= {};
        off[id][gap] = Math.round((off[id][gap] ?? 0) + at - last);
      }
    last = at;
  }

  return off;
};
const namesAtRest = (paints, chips) => {
  const { frames, size } = paints.at(-1);
  const names = chips.at(-1).chips.filter(({ isDrawn }) => isDrawn);
  const inSight = frames.filter((frame) => isInSight(frame, size));
  const isNamed = ({ id, rect: [left, top] }) =>
    names.some(
      ({ id: of, rect: [x, y, , height] }) => of === id && Math.abs(x - left) <= 1 && Math.abs(y + height - top) <= 1,
    );

  return {
    named: inSight.filter(isNamed).map(({ id }) => id),
    unnamed: inSight.filter((frame) => !isNamed(frame)).map(({ id }) => id),
  };
};

for (const [name, { files, file, old, grown, section, label }] of CASES)
  test(
    `${name}: frames that grow out of sight leave those in sight right, and an opened one is new`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, product, shot } = await openProduct(t, files);
      const boxes = () =>
        canvas()
          .locator(`[data-frame-box]:has([data-section="${section}"])`)
          .evaluateAll((all) =>
            all.map((box) => {
              const { x, y, width, height } = box.getBoundingClientRect();

              return [box.dataset.frameBox, ...[x, y, width, height].map(Math.round)];
            }),
          );
      const newCount = () => canvas().evaluate(() => document.querySelectorAll('[data-frame-box] [data-new]').length);
      const settled = async (wanted) => {
        await waitFor(async () => (await newCount()) === wanted, `${wanted} frames show the edit`, 60_000);
        let last = '';
        await waitFor(
          async () => {
            await page.waitForTimeout(1500);
            const now = JSON.stringify(await boxes());
            const isStill = now === last;
            last = now;

            return isStill;
          },
          'the frames stand still',
          60_000,
        );
      };
      const edit = (text) => writeFile(join(product, file), text);
      const pan = async (by) => {
        const { x, y, width, height } = await page.locator('iframe[src*="canvas.html"]').first().boundingBox();
        const [left, top] = [x + width * 0.95, y + height / 2];
        await page.mouse.move(left, top);
        await page.mouse.down({ button: 'middle' });
        await page.mouse.move(left, top + by, { steps: 3 });
        await page.mouse.up({ button: 'middle' });
        await page.waitForTimeout(700);
      };
      const watched = async (act) => {
        await canvas().evaluate(watchPaints, section);
        await page.evaluate(watchChips);
        await edit(grown);
        await act?.();
        await settled(FRAMES);
        const paints = await canvas().evaluate(() => (window.stopPaints(), window.seenPaints));
        const chips = await page.evaluate(() => {
          const all = window.seenChips;
          window.seenChips = null;

          return all;
        });

        return { paints, ...readPaints(paints), off: labelsOff(paints, chips), rest: namesAtRest(paints, chips) };
      };
      const back = async () => {
        await edit(old);
        await settled(0);
      };
      await waitFor(async () => (await boxes()).length === FRAMES, 'every frame is drawn', 90_000);
      await settled(0);
      await page
        .locator('et-tree[aria-label="Aufbau"] .et-tree-node-label')
        .filter({ has: page.locator(`[title="${label}"]`) })
        .first()
        .click();
      await page.waitForTimeout(2000);
      const isRight = (what, { paints, first, stale, over, waited, off, rest }, waits = true) => {
        t.diagnostic(`${what} ${JSON.stringify({ first, waited })}`);
        assert.ok(first.length > 0, `${what}: a frame in sight is new`);
        assert.equal(Object.keys(waited).length > 0, waits, `${what}: frames out of sight wait`);
        assert.deepEqual([stale, over], [[], []], `${what}: no old frame in sight, none over another`);
        for (const { frames } of paints)
          for (const { id, marked, marks } of frames)
            for (const mark of marks)
              assert.ok(
                mark.every((value, index) => Math.abs(value - marked[index]) <= 1),
                `${what}: the mark in ${id} lies on its section`,
              );
        for (const [id, gaps] of Object.entries(off)) {
          const long = Object.entries(gaps).filter(([, ms]) => ms > LABEL_MS);
          assert.ok(long.length <= 1, `${what}: the label of ${id} stays over its frame ${JSON.stringify(gaps)}`);
        }
        assert.ok(rest.named.length > 0, `${what}: a frame in sight has its name at rest`);
        assert.deepEqual(rest.unnamed, [], `${what}: every frame in sight has its name over it at rest`);
      };

      for (const by of [0, -700]) {
        if (by) await pan(by);
        const start = await boxes();
        isRight(`late ${by}`, await watched());
        const lateBoxes = await boxes();
        assert.notDeepEqual(lateBoxes, start);
        await shot(`late-growth-${name}-${by}`);
        await back();
        assert.deepEqual(await boxes(), start);
        await canvas().evaluate(() => {
          window.lateReplace = globalThis.studioReplaceMetadata;
          globalThis.studioReplaceMetadata = undefined;
        });
        isRight(`at once ${by}`, await watched(), false);
        assert.deepEqual(await boxes(), lateBoxes);
        await back();
        await canvas().evaluate(() => (globalThis.studioReplaceMetadata = window.lateReplace));
        if (by) await pan(-by);
      }

      const pages = page.locator('et-tree[aria-label="Seiten"]');
      await pages.locator('[aria-expanded="false"]').first().focus();
      await page.keyboard.press('ArrowRight');
      const row = pages.locator('.et-tree-node-label').filter({ hasText: LAST }).first();
      await row.waitFor();
      const firstNew = () => waitFor(async () => (await newCount()) > 0, 'the first frame is new');
      const wasOld = ({ waited }) => assert.ok(waited[`page-drawing-ansicht-${DRAWN}:desktop`] !== undefined);
      const opened = await watched(async () => {
        await firstNew();
        await row.click();
      });
      isRight('view', opened);
      wasOld(opened);
      await shot(`late-growth-${name}-view`);
      await back();
      await row.click();
      await page.waitForTimeout(1500);
      for (let step = 0; step < 4; step++) await pan(350);
      const run = await watched(async () => {
        await firstNew();
        await openPrototype({ page, canvas: canvas() });
        await shot(`late-growth-${name}-prototype`);
        await leavePrototype({ page, canvas: canvas() });
      });
      isRight('prototype', run);
      wasOld(run);
      const screens = run.paints.flatMap(({ frames }) => frames.filter(({ isScreen }) => isScreen));
      assert.ok(
        screens.some(({ isNew }) => isNew),
        'the prototype shows the edit',
      );
    },
  );
