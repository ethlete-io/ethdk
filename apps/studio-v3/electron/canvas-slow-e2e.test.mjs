import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SLOW = 'for (const end = performance.now() + 8000; performance.now() < end; ) Math.random();';
const ENDLESS = 'for (;;) Math.random();';

const classOf = (name, code) => `export class ${name} { constructor() { ${code} } }`;
const pageOf = (dir, { html, name, code = '' }) => {
  const source = dir === 'start' ? 'page' : 'content';

  return {
    [`pages/${dir}/page.json`]: JSON.stringify({ free: true, split: true, ...(name && { name }) }),
    [`pages/${dir}/${source}.html`]: html,
    [`pages/${dir}/${source}.css`]: '.ruhig, .schwer { margin: 12px; }',
    [`pages/${dir}/${source}.component.ts`]: classOf('Seite', code),
  };
};

/** The second page of the club runs `code` itself; the one of the store places an element that does. */
const PRODUCTS = [
  {
    name: 'club',
    slow: 'Mitglieder',
    codeFile: 'pages/mitglieder/content.component.ts',
    files: (code) => ({
      ...pageOf('start', {
        html: '<section data-section="plan" data-name="Plan"><h1 class="ruhig">Training am Dienstag</h1></section>',
      }),
      ...pageOf('mitglieder', {
        name: 'Mitglieder',
        html: '<section data-section="liste" data-name="Liste"><ul class="schwer"><li>Ada</li><li>Ben</li></ul></section>',
        code,
      }),
    }),
  },
  {
    name: 'store',
    slow: 'Bestand',
    codeFile: 'elements/tabelle/tabelle.component.ts',
    files: (code) => ({
      ...pageOf('start', {
        html: '<form class="ruhig" data-section="suche" data-name="Suche"><label>Suche <input /></label></form>',
      }),
      ...pageOf('bestand', {
        name: 'Bestand',
        html: '<section studio-element-tabelle data-section="tabelle" data-name="Tabelle"></section>',
      }),
      'elements/tabelle/tabelle.json': '{ "name": "Tabelle", "page": "bestand", "tag": "section" }',
      'elements/tabelle/tabelle.html': '<table class="schwer"><tr><td>Schrauben</td></tr></table>',
      'elements/tabelle/tabelle.css': ':host { display: block; }',
      'elements/tabelle/tabelle.component.ts': classOf('Tabelle', code),
    }),
  },
];

const openedWith = async (t, { files, codeFile }, code) => {
  const { page, product, pick } = await openProduct(t, files(code));
  const canvas = () => page.frames().findLast((frame) => frame.url().startsWith('studio-canvas://canvas/'));
  const drawn = (mark, ms = 60_000) =>
    waitFor(() => canvas().locator(`[data-ready] ${mark}`).count(), `${mark} is drawn`, ms);
  await drawn('.ruhig');

  return {
    canvas,
    drawn,
    pick,
    setCode: (next) => writeFile(join(product, codeFile), files(next)[codeFile]),
    leftOut: () => canvas().locator('[data-drawing]').allTextContents(),
  };
};

for (const one of PRODUCTS) {
  test(`${one.name}: a page with a long script that ends is shown`, { timeout: 240_000 }, async (t) => {
    const { canvas, drawn, pick, leftOut } = await openedWith(t, one, SLOW);
    const first = canvas();
    await first.evaluate(() => {
      globalThis.longestSilence = 0;
      let last = performance.now();
      setInterval(() => {
        const now = performance.now();
        globalThis.longestSilence = Math.max(globalThis.longestSilence, now - last);
        last = now;
      }, 20);
    });

    await pick(one.slow);
    await Promise.race([drawn('.schwer', 90_000), waitFor(() => first.isDetached(), 'the canvas is replaced', 90_000)]);
    assert.equal(first.isDetached(), false, 'the slow page keeps the canvas');
    assert.deepEqual(await leftOut(), []);
    const silence = await first.evaluate(() => globalThis.longestSilence);
    t.diagnostic(`${one.name}: longest silence ${Math.round(silence)} ms`);
    assert.ok(silence >= 7500, 'the canvas was silent for one whole script');
  });

  test(
    `${one.name}: only the endless page is left out, and it comes back opened again or repaired`,
    { timeout: 420_000 },
    async (t) => {
      const { canvas, drawn, pick, setCode, leftOut } = await openedWith(t, one, '');
      const first = canvas();
      await pick(one.slow);
      await drawn('.schwer');

      await setCode(ENDLESS);
      const changedAt = Date.now();
      await waitFor(() => first.isDetached(), 'the endless page ends its canvas', 120_000);
      t.diagnostic(`${one.name}: endless page gone after ${Date.now() - changedAt} ms`);
      const texts = await waitFor(async () => {
        const all = await leftOut();

        return all.length && all;
      }, 'the endless page is left out');
      const second = canvas();
      await pause(20_000);
      assert.equal(second.isDetached(), false, 'no loop of reloads');

      await pick('Startseite');
      await drawn('.ruhig');
      assert.deepEqual(await leftOut(), [], 'the other page is not taken for the endless one');

      await pick(one.slow);
      await waitFor(() => second.isDetached(), 'opened again, the page gets a new try', 60_000);
      await waitFor(async () => (await leftOut()).length, 'and is left out again');

      const third = canvas();
      await setCode('');
      await drawn('.schwer');
      assert.deepEqual(await leftOut(), [], 'repaired, it comes back by itself');
      assert.equal(third.isDetached(), false, 'in the same canvas');
      for (const text of texts) {
        assert.match(text, /lädt endlos/u);
        assert.doesNotMatch(text, /canvas/iu);
      }
    },
  );
}
