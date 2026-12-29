import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { plain } from './fixtures/kept-pages.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const STATES = 8;
const CASES = [
  { name: 'shop', base: SHOP, tag: 'section', text: 'Versand' },
  { name: 'club', base: CLUB, tag: 'article', text: 'Anfahrt' },
];
const drawingsOf = (tag, text, length = STATES) =>
  Array.from(
    { length },
    (_, index) =>
      `<page data-drawing="Ansicht ${index + 1}" data-press="mehr"><${tag} data-section="neu">${text} ${index}</${tag}></page>`,
  ).join('\n');

const watchPaints = () => {
  const seen = (window.seenOpen = { atPage: null, empty: [], ready: 0 });
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => {
    const ready = document.querySelectorAll('[data-frame-key*="zwei"] [data-ready]').length;
    seen.ready = ready;
    for (const box of document.querySelectorAll('[data-frame-box][data-frame-key*="zwei"]')) {
      const { top, bottom } = box.getBoundingClientRect();
      const isInSight = bottom > 0 && top < innerHeight;
      if (isInSight && !box.querySelector('[data-ready] [data-section]')) seen.empty.push(box.dataset.frameBox);
      seen.atPage ??= document.querySelectorAll('[data-frame-key*="zwei"]:has([data-section])').length;
    }
    requestAnimationFrame(() => port2.postMessage(null));
  };
  port2.postMessage(null);
};

for (const { name, base, tag, text } of CASES)
  test(
    `${name}: an opened page stands before its states out of sight are mounted, and a pan meets no empty frame`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas } = await openProduct(t, {
        ...base,
        ...plain('zwei', 'Zweite', {
          html: `<${tag} data-section="neu" data-name="Neu"><h2>${text}</h2><button type="button" id="mehr">Mehr</button></${tag}>`,
          css: `[data-section="neu"] { height: 900px; }`,
        }),
        'pages/zwei/content.drawings.html': drawingsOf(tag, text),
      });
      await waitFor(() => canvas()?.locator('[data-frame-box="page:phone"] [data-ready]').count(), 'the start', 90_000);
      await page.waitForTimeout(2000);
      await canvas().evaluate(watchPaints);
      await pageRowIn(page, 'Zweite').first().click();
      const seen = () => canvas().evaluate(() => window.seenOpen);
      await waitFor(async () => (await seen()).atPage !== null, 'the page', 60_000);
      await page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        view.viewMoved = true;
        view.ty.set(view.ty() - innerHeight);
      });
      const all = (STATES + 1) * 2;
      await waitFor(async () => (await seen()).ready === all, 'every state', 60_000);
      await page.waitForTimeout(1000);
      const { atPage, empty } = await seen();
      t.diagnostic(`${atPage} of ${all} mounted as the page appears`);
      assert.ok(atPage < all / 2, `${atPage} of ${all} frames were mounted before the page was shown`);
      assert.deepEqual(empty, []);
    },
  );

const waitsOf = (id) => {
  const { turns, isTakingTurns } = window.ng.getComponent(document.querySelector('et-canvas-frames')).designFrames;
  const sites = [...document.querySelectorAll(`[data-frame-key*="${id}"] et-design-component-site`)].map((element) =>
    window.ng.getComponent(element),
  );

  return {
    turns: turns.size,
    isTakingTurns,
    isLoading: document.documentElement.hasAttribute('data-frames-loading'),
    failed: sites.filter((site) => site.error() !== null).length,
    shown: sites.filter((site) => site.error() === null && site.ready()).length,
  };
};
const AT_REST = { turns: 0, isTakingTurns: false, isLoading: false };
const restOf = async (canvas, id) => {
  await waitFor(async () => !(await canvas().evaluate(waitsOf, id)).isLoading, 'every frame', 60_000);
  await canvas().page().waitForTimeout(500);

  return canvas().evaluate(waitsOf, id);
};

for (const { name, base, tag, text } of CASES)
  test(
    `${name}: states mount below a page that fails, and leave no turn when it is left`,
    { timeout: 300_000 },
    async (t) => {
      const html = `<${tag} data-section="neu" data-name="Neu"><h2>${text}</h2><button type="button" id="mehr">Mehr</button></${tag}>`;
      const source = `let seiten = 0;
export class Seite {
  public constructor() {
    if (++seiten <= 2) throw new Error('absichtlich');
  }
}`;
      const { page, canvas } = await openProduct(t, {
        ...base,
        ...plain('wirft', 'Werfende', { html, source }),
        'pages/wirft/content.drawings.html': drawingsOf(tag, text),
        ...plain('kaputt', 'Kaputte', { html, source: 'export class Seite { public alles = globalThis; }' }),
        'pages/kaputt/content.drawings.html': drawingsOf(tag, text),
        ...plain('viele', 'Volle', { html }),
        'pages/viele/content.drawings.html': drawingsOf(tag, text, 40),
      });
      await waitFor(() => canvas()?.locator('[data-frame-box="page:phone"] [data-ready]').count(), 'the start', 90_000);
      await page.waitForTimeout(2000);
      const open = (label) => pageRowIn(page, label).first().click();

      await open('Werfende');
      await waitFor(async () => (await canvas().evaluate(waitsOf, 'wirft')).failed > 0, 'the error', 60_000);
      assert.deepEqual(await restOf(canvas, 'wirft'), { ...AT_REST, failed: 2, shown: STATES * 2 });

      await open('Kaputte');
      await waitFor(async () => (await canvas().evaluate(waitsOf, 'kaputt')).failed > 0, 'the refusal', 60_000);
      const { shown, ...refused } = await restOf(canvas, 'kaputt');
      t.diagnostic(`refused: ${JSON.stringify(refused)}`);
      assert.deepEqual({ ...refused, failed: refused.failed > 0 }, { ...AT_REST, failed: true });
      assert.equal(shown, 0);

      await open('Volle');
      await waitFor(async () => (await canvas().evaluate(waitsOf, 'viele')).turns > 0, 'a waiting state', 60_000);
      await open('Werfende');
      const left = await canvas().evaluate(waitsOf, 'viele');
      t.diagnostic(`as the page is left: ${JSON.stringify(left)}`);
      await waitFor(
        async () => !(await canvas().locator('[data-frame-key*="viele"]').count()),
        'the page left',
        60_000,
      );
      const { turns, isTakingTurns, isLoading } = await restOf(canvas, 'viele');
      assert.deepEqual({ turns, isTakingTurns, isLoading }, AT_REST);
    },
  );
