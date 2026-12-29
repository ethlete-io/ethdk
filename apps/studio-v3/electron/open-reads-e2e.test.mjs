import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { plain } from './fixtures/kept-pages.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const long = (ids) =>
  `@media (max-width: 600px) { ${ids.map((id) => `[data-section="${id}"]`).join(', ')} { height: 700px; } }`;
const CASES = [
  {
    name: 'shop',
    files: {
      ...SHOP,
      ...plain('zwei', 'Zweite', {
        html: '<header data-section="oben" data-name="Oben" class="oben">Versand</header><section data-section="wege" data-name="Wege"><h2>Wege</h2></section><section data-section="preise" data-name="Preise"><h2>Preise</h2></section>',
        css: `.oben { position: sticky; top: 0; height: 64px; background: rgb(226, 206, 170); } ${long(['wege', 'preise'])}`,
      }),
    },
    cover: { section: 'preise', coverTop: 72, coverBottom: 0 },
  },
  {
    name: 'club',
    files: {
      ...CLUB,
      ...plain('zwei', 'Zweite', {
        html: '<article data-section="anfahrt" data-name="Anfahrt"><p>Mit dem Bus</p></article><article data-section="platz" data-name="Platz"><p>Zwei Felder</p></article><div data-section="ruf" data-name="Ruf" class="ruf">Anrufen</div>',
        css: `.ruf { position: fixed; inset: auto 0 0; height: 56px; background: rgb(214, 236, 255); } ${long(['anfahrt', 'platz'])}`,
      }),
    },
    cover: { section: 'anfahrt', coverTop: 0, coverBottom: 56 },
  },
];

const watchReads = () => {
  window.sent = [];
  window.reads = { shown: 0, next: 0 };
  const measureIn = (value) =>
    value && typeof value === 'object'
      ? 'reach' in value && 'heights' in value
        ? value
        : Object.values(value).map(measureIn).find(Boolean)
      : undefined;
  const { postMessage } = MessagePort.prototype;
  MessagePort.prototype.postMessage = function (message, ...rest) {
    const measure = measureIn(message);
    if (measure) window.sent.push(structuredClone(measure));

    return postMessage.call(this, message, ...rest);
  };
  const { querySelectorAll } = Element.prototype;
  Element.prototype.querySelectorAll = function (selector) {
    if (
      selector === '*' &&
      this.matches('[data-frame-scroll]') &&
      document.querySelector('[data-frame-scroll^="next:"]')
    )
      window.reads[this.dataset.frameScroll.startsWith('next:') ? 'next' : 'shown']++;

    return querySelectorAll.call(this, selector);
  };
};

for (const { name, files, cover } of CASES)
  test(
    `${name}: while a page opens, only its finished frames are read for what their bars cover`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas } = await openProduct(t, files);
      const isDrawn = (section) =>
        canvas().locator(`[data-frame-box="page:phone"]:has([data-ready] [data-section="${section}"])`).count();
      await waitFor(
        () => canvas()?.locator('[data-frame-box="page:phone"] [data-ready]').count(),
        'the start page',
        90_000,
      );
      await page.waitForTimeout(2000);
      await canvas().evaluate(watchReads);
      await pageRowIn(page, 'Zweite').first().click();
      await waitFor(() => isDrawn(cover.section), 'the other page', 60_000);
      await page.waitForTimeout(1000);
      const { sent, reads } = await canvas().evaluate(() => ({ sent: window.sent, reads: window.reads }));
      t.diagnostic(JSON.stringify(reads));

      const during = sent.filter(({ next }) => next);
      assert.ok(during.length, 'measures were sent while the page was drawn');
      assert.equal(reads.shown, 0, 'no frame of the page that is left was read');
      for (const { reach, next } of during) {
        assert.equal(reach, null, 'the page that is left keeps the answer it had');
        for (const id of Object.keys(next.measure.reach ?? {}))
          assert.ok(
            next.measure.finished.some((key) => key.includes(id)),
            `${id} was read before it was finished`,
          );
      }
      const { section, ...covers } = cover;
      const { coverTop, coverBottom } =
        sent.findLast(({ reach }) => reach?.['page:phone'])?.reach['page:phone'][section] ?? {};
      assert.deepEqual(
        { coverTop: Math.round(coverTop), coverBottom: Math.round(coverBottom) },
        covers,
        'the opened page has its answer',
      );
    },
  );
