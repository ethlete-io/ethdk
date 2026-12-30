import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, CLUB, element, openProduct, SHOP, writeRound } from './fixtures/split-canvas.mjs';

const ROUNDS = Number(process.env['STUDIO_PLACE_ROUNDS'] ?? 2);
const KEYS = ['a', 'b', 'c', 'd'];

const long = (id, name) =>
  element(id, {
    name,
    tag: 'section',
    html: `<h2>${name}</h2>${Array.from({ length: 24 }, (_, at) => `<p>${name}, Absatz ${at + 1}</p>`).join('')}`,
    css: ':host { display: block; padding: 32px; } p { margin: 0 0 28px; font-size: 18px; }',
  });
const longTag = (id, name) => `<section studio-element-${id} data-section="${id}" data-name="${name}"></section>`;

const PRODUCTS = [
  {
    id: 'shop',
    row: 'Regal',
    section: 'regal',
    covers: ['kopf'],
    files: {
      ...SHOP,
      'pages/start/page.html': SHOP['pages/start/page.html']
        .replace('<main', `${longTag('herkunft', 'Herkunft')}\n<main`)
        .replace('</main>', `</main>\n${longTag('brauen', 'Brauen')}`),
      ...long('herkunft', 'Herkunft'),
      ...long('brauen', 'Brauen'),
    },
  },
  {
    id: 'club',
    row: 'Spieltag',
    section: 'spieltag',
    covers: ['tafel', 'leiste'],
    files: {
      ...CLUB,
      'pages/start/page.html': `<div studio-element-tafel data-section="tafel" data-name="Tafel"></div>
${longTag('chronik', 'Chronik')}
${CLUB['pages/start/page.html']}
${longTag('anfahrt', 'Anfahrt')}`,
      ...long('chronik', 'Chronik'),
      ...long('anfahrt', 'Anfahrt'),
      ...element('tafel', {
        name: 'Tafel',
        tag: 'div',
        html: '<b>Heute 15 Uhr</b>',
        css: ':host { display: block; position: fixed; inset: 0 0 auto; z-index: 3; padding: 34px 20px; background: rgb(200, 30, 40); color: white; font-size: 24px; }',
      }),
    },
  },
];

const OPENED = `<button type="button" id="mehr" (click)="fenster.showModal()">Mehr</button>
<dialog #fenster><p>Offen</p><button type="button" (click)="fenster.close()">Zu</button></dialog>`;

const variantOf = (files, { section, key }) => {
  const own = (ending) => files[`elements/${section}/${section}.${ending}`];
  const opens = key === 'a' || key === 'c';

  return {
    recommended: key === 'a',
    files: {
      html: `${own('html')}<p>Weg ${key}</p>${opens ? OPENED : '<img src="fehlt.png" alt="">'}`,
      css: own('css'),
      ...(own('component.ts') && { 'component.ts': own('component.ts') }),
      ...(opens && { 'drawings.html': '<page data-drawing="offen" data-press="mehr"></page>' }),
    },
  };
};

const stateOf = (canvas, { frame, section, covers }) =>
  canvas.locator(`[data-frame-box="${frame}"]`).evaluate(
    (box, wanted) => {
      const place = box.querySelector(`[data-section="${wanted.section}"]`);
      const scroller = box.querySelector('[data-frame-scroll]');
      if (!place || !scroller || !box.querySelector('[data-ready]')) return null;
      const at = scroller.getBoundingClientRect();
      const scale = at.height / scroller.offsetHeight;
      const rowsOf = (one) => {
        const { top, bottom } = one.getBoundingClientRect();

        return { top: Math.round((top - at.top) / scale), bottom: Math.round((bottom - at.top) / scale) };
      };
      const bars = wanted.covers
        .map((id) => box.querySelector(`[data-section="${id}"]`))
        .filter((bar) => bar?.getClientRects().length)
        .map(rowsOf);

      return {
        ...rowsOf(place),
        from: Math.max(0, ...bars.filter(({ top }) => top <= 0).map(({ bottom }) => bottom)),
        to: Math.min(scroller.clientHeight, ...bars.filter(({ top }) => top > 0).map(({ top }) => top)),
        scrolled: scroller.scrollTop,
        shown: getComputedStyle(box).opacity !== '0' && getComputedStyle(box).visibility === 'visible',
      };
    },
    { section, covers },
  );

const SCALE = 0.6;

const bringIntoView = async (page, frame) => {
  await page.evaluate(
    ({ frame, scale }) => {
      const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
      const { x, y } = canvas
        .layoutAt()(scale)
        .frames.find(({ id }) => id === frame);
      canvas.scale.set(scale);
      canvas.tx.set(60 - x * scale);
      canvas.ty.set(60 - y * scale);
    },
    { frame, scale: SCALE },
  );
  await page.waitForTimeout(1000);
};

const scrollByHand = async (page, frame) => {
  const thumb = page.locator(`[data-scrollbar="${frame}"] .et-scrollbar-thumb`);
  await thumb.hover();
  const { x, y, width, height } = await thumb.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2, y + height / 2 - 40, { steps: 5 });
  await page.mouse.up();
  await page.mouse.move(5, 5);
};

for (const { id, row, section, covers, files } of PRODUCTS) {
  test(
    `${id}: the changed place is whole in sight below what is fixed over the page`,
    { timeout: 600_000 },
    async (t) => {
      const app = await openProduct(t, files);
      await waitFor(async () => (await app.framesOf()).filter(({ ready }) => ready).length >= 2, 'the page', 90_000);
      await app.pick(row);
      await app.page.waitForTimeout(1500);
      const wrong = [];
      let frames = 0;
      let jumps = 0;
      for (let round = 1; round <= ROUNDS; round += 1) {
        await writeRound(
          app.product,
          `${section}-round-${round}`,
          Object.fromEntries(KEYS.map((key) => [key, variantOf(files, { section, key })])),
        );
        const ids = KEYS.flatMap((key) => BOTH.map((device) => `section:${section}:r${round}:${key}:${device}`));
        const seen = Object.fromEntries(ids.map((frame) => [frame, []]));
        const readAll = async () => {
          for (const frame of ids) {
            if (!(await app.canvas().locator(`[data-frame-box="${frame}"]`).count())) continue;
            const state = await stateOf(app.canvas(), { frame, section, covers });
            const text = JSON.stringify(state);
            if (state && text !== JSON.stringify(seen[frame].at(-1))) seen[frame].push(state);
          }
        };
        await waitFor(
          async () => {
            await readAll();

            return ids.every((frame) => seen[frame].at(-1)?.scrolled > 0);
          },
          `round ${round} stands`,
          90_000,
        ).catch((error) => t.diagnostic(String(error)));
        const until = Date.now() + 4000;
        while (Date.now() < until) await readAll();
        for (const frame of ids) {
          frames += 1;
          const last = seen[frame].at(-1);
          const stood = seen[frame].filter(({ shown, scrolled }) => shown && scrolled > 0);
          if (new Set(stood.map(({ top }) => top)).size > 1) jumps += 1;
          if (!last || last.top < last.from - 1 || last.bottom > last.to + 1) wrong.push({ frame, ...last });
        }
        await app.shot(`frame-place-${id}-${round}`);
      }
      t.diagnostic(`${id}: ${wrong.length} of ${frames} frames wrong, ${jumps} jumped`);
      const scrolledOf = (frame) =>
        app
          .canvas()
          .locator(`[data-frame-box="${frame}"] [data-frame-scroll]`)
          .evaluate((scroller) => scroller.scrollTop);
      const chosen = {};
      for (const [key, device] of ['a', 'b'].flatMap((one) => BOTH.map((device) => [one, device]))) {
        const frame = `section:${section}:r${ROUNDS}:${key}:${device}`;
        await bringIntoView(app.page, frame);
        await app.shot(`frame-place2-${id}-${key}-${device}`);
        const before = await scrolledOf(frame);
        await scrollByHand(app.page, frame);
        chosen[frame] = await waitFor(async () => {
          const now = await scrolledOf(frame);

          return now < before - 20 && now;
        }, `${frame} scrolls by hand`);
      }
      await appendFile(join(app.product, 'pages/start/page.css'), '\nbody { outline-color: rgb(1, 2, 3); }');
      const redrawn = () =>
        app
          .canvas()
          .locator(`[data-frame-box="${Object.keys(chosen)[0]}"] [data-section="${section}"]`)
          .evaluate((place) => {
            for (let at = place; at; at = at.parentElement)
              if (getComputedStyle(at).outlineColor === 'rgb(1, 2, 3)') return true;

            return false;
          });
      await waitFor(redrawn, 'the changed page is drawn', 60_000);
      await app.page.waitForTimeout(2000);
      for (const [frame, scrolled] of Object.entries(chosen)) assert.equal(await scrolledOf(frame), scrolled, frame);
      assert.deepEqual(wrong, []);
    },
  );
}
