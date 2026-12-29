import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const longPage = (name, section, words) => ({
  'pages/lang/page.json': JSON.stringify({ free: true, split: true, name }),
  'pages/lang/content.html': `<section class="oben" data-section="oben" data-name="Oben"><h1>${name}</h1></section>
<section class="ziel" data-section="ziel" data-name="${section}"><h2>${words}</h2></section>`,
  'pages/lang/content.css':
    '.oben, .ziel { box-sizing: border-box; padding: 32px; } .oben { height: 2400px; } .ziel { height: 900px; }',
});

const CASES = [
  {
    name: 'shop',
    files: { ...SHOP, ...longPage('Kurse', 'Termine', 'Samstags um zehn') },
    page: 'Kurse',
    section: 'Termine',
  },
  {
    name: 'club',
    files: { ...CLUB, ...longPage('Anfahrt', 'Parken', 'Hinter der Halle') },
    page: 'Anfahrt',
    section: 'Parken',
  },
];

/** From now on the canvas measures every 30 ms, the last frame 1 px higher or lower, and answers `window.answerMs` late. */
const measureSteadily = (canvas) =>
  canvas.evaluate(() => {
    const { postMessage } = MessagePort.prototype;
    let run = 0;
    let measured = null;
    let revision = 0;
    window.answerMs = 150;
    MessagePort.prototype.postMessage = function (message, ...rest) {
      revision = Math.max(revision, message?.revision ?? 0);
      if (message?.kind === 'measure' && message.measure.heights) measured = { port: this, message };
      if (message?.kind === 'answer') setTimeout(() => postMessage.call(this, message, ...rest), window.answerMs);
      else postMessage.call(this, message, ...rest);
    };
    setInterval(() => {
      if (!measured) return;
      const { port, message } = measured;
      const { heights } = message.measure;
      const last = Object.keys(heights).at(-1);
      const measure = { ...message.measure, heights: { ...heights, [last]: heights[last] + (++run % 2) } };
      postMessage.call(port, { ...message, revision, measure });
    }, 30);
  });

for (const { name, files, page: pageName, section } of CASES)
  test(
    `a clicked section comes into sight while the canvas keeps measuring (${name})`,
    { timeout: 240_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const { page } = app;
      await page.setViewportSize({ width: 1440, height: 900 });
      await measureSteadily(app.canvas());
      await pageRowIn(page, pageName).click();
      const target = app.canvas().locator('[data-frame-box="page:desktop"] [data-section="ziel"]');
      await target.waitFor();
      await page.waitForTimeout(1500);
      const isInSight = async () => {
        const { y } = await target.boundingBox();

        return y >= 0 && y < 300;
      };
      const wait = (ms) => page.waitForTimeout(ms);
      const viewNow = () =>
        page.evaluate(() => {
          const canvas = window.ng.getComponent(document.querySelector('et-canvas'));

          return [canvas.tx(), canvas.ty(), canvas.scale()];
        });
      const runs = () => page.evaluate(() => window.layoutsSeen);
      await page.evaluate(() => {
        const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
        const { revealSection } = canvas;
        window.layoutsSeen = 0;
        canvas.revealSection = function (...args) {
          window.layoutsSeen++;

          return revealSection.apply(this, args);
        };
      });

      assert.ok(!(await isInSight()), 'the section is out of sight before the click');
      await sectionRowsIn(page, section).first().click();
      await waitFor(isInSight, 'the clicked section is in sight', 5000);
      assert.ok((await runs()) > 2, `measures came before the answer (${await runs()})`);

      await sectionRowsIn(page, 'Oben').first().click();
      await waitFor(async () => !(await isInSight()), 'the first section is back', 5000);
      await wait(500);
      await app.canvas().evaluate(() => (window.answerMs = 1000));
      const before = await viewNow();
      await sectionRowsIn(page, section).first().click();
      await wait(200);
      assert.deepEqual(await viewNow(), before, 'the answer is still on its way');
      const room = await page.locator('et-canvas').boundingBox();
      await page.mouse.move(room.x + room.width / 2, room.y + room.height / 2);
      await page.mouse.wheel(0, 120);
      await waitFor(async () => (await viewNow()).join() !== before.join(), 'the person moves the view', 5000);
      await wait(300);
      const moved = await viewNow();
      await wait(2500);
      assert.deepEqual(await viewNow(), moved, 'the view stays where the person moved it');
      assert.deepEqual(app.errors, []);
    },
  );
