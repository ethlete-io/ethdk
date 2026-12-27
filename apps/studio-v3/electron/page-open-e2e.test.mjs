import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const PRODUCTS = {
  shop: {
    html: `<main data-section="regal" data-name="Regal"><h1>Regal</h1><div style="height: 1800px"></div>
<button type="button" id="kasse" (click)="fenster.showModal()">Kasse</button><dialog #fenster>Danke</dialog>
<button type="button" id="mehr" (click)="offen.set(true)">Mehr</button>@if (offen()) {<div style="height: 700px">Alles</div>}</main>`,
    css: 'body { background: rgb(18, 18, 24); color: white; }',
    states: ['mehr', 'kasse'],
  },
  notes: {
    html: `<article data-section="notiz" data-name="Notiz"><p>Kurz</p>
<button type="button" id="auf" (click)="offen.set(true)">Auf</button>@if (offen()) {<p style="height: 1500px">Text</p>}</article>`,
    css: 'body { background: white; }',
    states: ['auf'],
  },
};
const filesOf = ({ html, css, states }) => ({
  'pages/start/page.html': '<main data-section="start" data-name="Start"><h1>Start</h1></main>',
  'pages/start/page.css': 'body { background: rgb(240, 240, 240); }',
  'pages/start/page.component.ts': 'export class Seite {}',
  'pages/mehr/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite Seite' }),
  'pages/mehr/content.html': html,
  'pages/mehr/content.css': css,
  'pages/mehr/content.component.ts':
    "import { signal } from '@angular/core';\nexport class Seite { public offen = signal(false); }",
  'pages/mehr/content.drawings.html': states
    .map((id) => `<page data-drawing="Zustand ${id}" data-press="${id}"></page>`)
    .join('\n'),
});

/** Every different set of boxes seen from now on, painted frame by painted frame. */
const watch = (selector) => {
  const seen = (globalThis.boxesSeen = []);
  const look = () => {
    const boxes = Object.fromEntries(
      [...document.querySelectorAll(selector)].map((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        const name = element.dataset.frameBox ?? element.textContent.trim();

        return [name, [left, top, width, height].map(Math.round).join()];
      }),
    );
    const text = JSON.stringify(boxes);
    if (seen.at(-1)?.text !== text) seen.push({ text, boxes });
    requestAnimationFrame(look);
  };
  look();
};
const isState = (id) => id.includes('drawing-');

for (const [name, product] of Object.entries(PRODUCTS))
  test(`${name}: a page stands before its states are drawn, and they move nothing`, { timeout: 120_000 }, async (t) => {
    const { page, canvas, shot } = await openProduct(t, filesOf(product));
    await page.waitForTimeout(3000);
    await canvas().evaluate(watch, '[data-frame-box]');
    await page.evaluate(watch, 'et-canvas :is(button, span, p, [data-frame-label])');
    await pageRowIn(page, 'Zweite Seite').first().click();
    const seen = () => canvas().evaluate(() => globalThis.boxesSeen.map(({ boxes }) => boxes));
    const count = product.states.length * 2;
    await waitFor(
      async () => Object.keys((await seen()).at(-1)).filter(isState).length === count,
      'every state',
      30_000,
    );
    await page.waitForTimeout(1500);
    await shot(`page-open-${name}`);
    const pictures = await seen();
    const told = JSON.stringify(pictures);
    assert.equal(pictures.length, 3, `the page before, the page, the page with its states: ${told}`);
    const [, alone, whole] = pictures;
    assert.deepEqual(Object.keys(alone).filter(isState), [], told);
    assert.deepEqual(Object.keys(alone).sort(), ['page:desktop', 'page:phone']);
    for (const [id, box] of Object.entries(alone)) assert.equal(whole[id], box, `${id} moved`);
    const names = await page.evaluate(() => globalThis.boxesSeen.length);
    assert.equal(names, 3, 'the names come and stay with their frames');
  });

/** The states move for a while as they open, so the act of the test meets them in motion. */
const openedSlowly = (product) => ({
  ...product,
  css: `${product.css} @keyframes auf { from { opacity: 0; } } dialog[open], div[style*='700'], p[style*='1500'] { animation: auf 1700ms; }`,
});

/** The canvas tells of no finished state until the returned function runs. */
const holdStates = async (canvas) => {
  await canvas.evaluate(() => {
    const { postMessage } = MessagePort.prototype;
    const withoutStates = (measure) =>
      measure?.finished
        ? { ...measure, finished: measure.finished.filter((key) => !key.includes('drawing-')) }
        : measure;
    let sendLast;
    MessagePort.prototype.postMessage = function (message, ...rest) {
      if (message?.kind !== 'measure') return postMessage.call(this, message, ...rest);
      const { measure } = message;
      const next = measure.next && { ...measure.next, measure: withoutStates(measure.next.measure) };
      sendLast = () => postMessage.call(this, message, ...rest);
      postMessage.call(this, { ...message, measure: { ...withoutStates(measure), ...(next && { next }) } }, ...rest);
    };
    globalThis.releaseStates = () => {
      MessagePort.prototype.postMessage = postMessage;
      sendLast?.();
    };
  });

  return () => canvas.evaluate(() => globalThis.releaseStates());
};

const openedWithStatesHeld = async (t, product) => {
  const opened = await openProduct(t, filesOf(openedSlowly(product)));
  const { page, canvas } = opened;
  const row = pageRowIn(page, 'Zweite Seite').first();
  await page.waitForTimeout(3000);
  const idsNow = () =>
    canvas().evaluate(() => [...document.querySelectorAll('[data-frame-box]')].map((box) => box.dataset.frameBox));
  const second = () => canvas().locator('[data-frame-box="page:desktop"] #' + product.states[0]);
  const opensAlone = async () => {
    const release = await holdStates(canvas());
    await row.click();
    await second().waitFor({ state: 'attached', timeout: 30_000 });
    assert.deepEqual((await idsNow()).filter(isState), [], 'the states are not there yet');

    return release;
  };
  const allStates = () =>
    waitFor(async () => (await idsNow()).filter(isState).length === product.states.length * 2, 'every state', 30_000);

  return { ...opened, idsNow, opensAlone, allStates };
};

for (const [name, product] of Object.entries(PRODUCTS)) {
  const last = product.states.at(-1);

  test(`${name}: a view moved past the page before the states appear stays there`, { timeout: 120_000 }, async (t) => {
    const { page, canvas, idsNow, opensAlone, allStates, shot, errors } = await openedWithStatesHeld(t, product);
    const release = await opensAlone();
    const area = await page.locator('et-canvas').boundingBox();
    const frame = () => canvas().locator('[data-frame-box="page:desktop"]').boundingBox();
    const x = area.x + 12;
    for (let drag = 0; drag < 3; drag += 1) {
      await page.mouse.move(x, area.y + 100);
      await page.mouse.down();
      await page.mouse.move(x, area.y + area.height - 150, { steps: 5 });
      await page.mouse.up();
    }
    const moved = (await frame()).y;
    assert.ok(moved > area.y + area.height, `the page is out of view: ${moved}`);
    assert.deepEqual((await idsNow()).filter(isState), [], 'the view was moved before the states');
    await release();
    await allStates();
    await page.waitForTimeout(1500);
    await shot(`page-open-moved-${name}`);
    assert.equal((await frame()).y, moved, 'the view stays where the person left it');
    assert.deepEqual(errors, []);
  });

  test(
    `${name}: a click on the row of a state before the states appear leads to it`,
    { timeout: 120_000 },
    async (t) => {
      const { page, canvas, idsNow, opensAlone, allStates, shot, errors } = await openedWithStatesHeld(t, product);
      const stateRow = page
        .locator('et-tree[aria-label="Seiten"] .et-tree-node-label')
        .filter({ hasText: `Zustand ${last}` });
      const release = await opensAlone();
      await stateRow.first().click();
      assert.deepEqual((await idsNow()).filter(isState), [], 'the click came before the states');
      await release();
      await allStates();
      await page.waitForTimeout(1500);
      await shot(`page-open-row-${name}`);
      const marked = await page
        .locator('et-tree[aria-label="Seiten"] [aria-selected="true"] .et-tree-node-label')
        .allInnerTexts();
      assert.match(marked.join(), new RegExp(`Zustand ${last}`, 'u'));
      const seen = await canvas()
        .locator(`[data-frame-box="page-drawing-zustand-${last}:desktop"]`)
        .evaluate((box) => {
          const { top, bottom, height } = box.getBoundingClientRect();

          return { top, bottom, height, screen: innerHeight };
        });
      const share = (Math.min(seen.bottom, seen.screen) - Math.max(seen.top, 0)) / Math.min(seen.height, seen.screen);
      assert.ok(share > 0.5, `the state is in view: ${JSON.stringify(seen)}`);
      assert.deepEqual(errors, []);
    },
  );

  test(
    `${name}: a file change before the states appear reaches the page and every state`,
    { timeout: 120_000 },
    async (t) => {
      const {
        page,
        product: dir,
        canvas,
        idsNow,
        opensAlone,
        allStates,
        shot,
        errors,
      } = await openedWithStatesHeld(t, product);
      const release = await opensAlone();
      const changed = product.html.replace(/<h1>Regal|<p>Kurz/u, '$& neu');
      await writeFile(join(dir, 'pages/mehr/content.html'), changed);
      await canvas()
        .locator('[data-frame-box="page:desktop"]')
        .filter({ hasText: ' neu' })
        .waitFor({ state: 'attached', timeout: 30_000 });
      assert.deepEqual((await idsNow()).filter(isState), [], 'the change came before the states');
      await release();
      await allStates();
      const texts = () =>
        canvas().evaluate(() =>
          Object.fromEntries(
            [...document.querySelectorAll('[data-frame-box]')].map((box) => [
              box.dataset.frameBox,
              [
                !!box.querySelector('[data-ready]'),
                / neu/u.test(box.textContent),
                !!box.querySelector('[data-design-error]'),
              ].join(),
            ]),
          ),
        );
      let told;
      await waitFor(
        async () => Object.values((told = await texts())).every((text) => text === 'true,true,false'),
        'the change in every frame',
        30_000,
      ).catch((error) => assert.fail(`${error.message} ${JSON.stringify(told)}`));
      await page.waitForTimeout(1500);
      await shot(`page-open-change-${name}`);
      const opened = await canvas().evaluate(
        (states) =>
          states.map(
            (id) =>
              [...document.querySelectorAll(`[data-frame-box^="page-drawing-zustand-${id}"]`)].filter((box) =>
                [...box.querySelectorAll("dialog[open], div[style*='700'], p[style*='1500']")].some((element) =>
                  element.checkVisibility(),
                ),
              ).length,
          ),
        product.states,
      );
      assert.deepEqual(
        opened,
        product.states.map(() => 2),
        'every state stands open',
      );
      assert.equal((await idsNow()).filter(isState).length, product.states.length * 2);
      assert.deepEqual(errors, []);
    },
  );
}
