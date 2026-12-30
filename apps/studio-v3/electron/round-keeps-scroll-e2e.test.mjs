import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { dragScrollbar } from './fixtures/drag-scrollbar.mjs';
import { sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { BOTH, CLUB, copyOf, openProduct, roundIds, roundShown, SHOP, writeRound } from './fixtures/split-canvas.mjs';

const withCss = (files, css) => ({ ...files, 'pages/start/page.css': `${files['pages/start/page.css']} ${css}` });

const CASES = [
  {
    name: 'club',
    files: withCss(CLUB, '@media (max-width: 600px) { [data-section="spieltag"] { min-height: 600px; } }'),
    round: 'spieltag',
    other: 'verein',
    old: '<h1>Spieltag',
    ways: ['<h1>Nächste Spiele', '<h1>Am Samstag'],
  },
  {
    name: 'shop',
    files: withCss(SHOP, '[data-section="regal"] { min-height: 1100px; } [data-section="fuss"] { min-height: 500px; }'),
    round: 'filter',
    other: 'fuss',
    old: 'Sorten',
    ways: ['Bohnen', 'Unsere Bohnen'],
  },
];
const rowOf = (id) => id[0].toUpperCase() + id.slice(1);
const OWN = 40;

for (const { name, files, round, other, old, ways } of CASES)
  test(
    `marking another section leaves the open alternatives where they are scrolled to (${name})`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const { page, canvas } = app;
      const ids = roundIds(round, ['a', 'b'], BOTH);
      const boxOf = (id) => canvas().locator(`[data-frame-box="${id}"]`);
      const offsetOf = (id) =>
        boxOf(id).evaluate((box) => Math.round(box.querySelector('[data-frame-scroll]')?.scrollTop ?? 0));
      const offsets = async () =>
        Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await offsetOf(id)])));
      const still = async () => {
        let last = '';
        await waitFor(async () => {
          await page.waitForTimeout(700);
          const next = JSON.stringify([await offsets(), (await app.framesOf()).map(({ id, box }) => [id, box])]);
          const isStill = next === last;
          last = next;

          return isStill;
        }, 'the frames stand still');
      };
      const isHeadingShown = (id) =>
        boxOf(id).evaluate((box) => {
          const screen = box.getBoundingClientRect();
          const heading = box.querySelector('h1, h2').getBoundingClientRect();

          return heading.top >= screen.top && heading.bottom <= screen.bottom;
        });
      const mark = async (id) => {
        await sectionRowsIn(page, rowOf(id)).first().click();
        await still();
      };
      const wayOf = (text) => {
        const { files: copy } = copyOf(files, round);

        return { files: { ...copy, html: copy.html.replace(old, text) } };
      };

      await sectionRowsIn(page, rowOf(round)).first().click({ timeout: 90_000 });
      await writeRound(app.product, `${round}-round-1`, {
        a: { ...wayOf(ways[0]), recommended: true },
        b: wayOf(ways[1]),
      });
      await roundShown(app, { id: round, alternatives: ['a', 'b'], devices: BOTH });
      await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
      await still();
      const [first] = ids;
      await dragScrollbar(page, { frame: boxOf(first), distance: OWN });
      await still();
      const own = await offsets();
      assert.ok(own[first] > 0, `the first alternative is scrolled by hand (${own[first]})`);

      const spot = await boxOf('page:desktop').locator(`[data-section="${other}"]`).boundingBox();
      await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
      await still();
      await app.shot(`round-keeps-scroll-${name}`);
      assert.deepEqual(await offsets(), own, 'a mark on the canvas scrolls no alternative');
      assert.ok((await offsetOf('page:phone')) > 0, 'the page on the phone goes to the marked section');

      await dragScrollbar(page, { frame: boxOf(first), distance: 1000 });
      await still();
      assert.ok(!(await isHeadingShown(first)), 'the changed heading is scrolled away by hand');
      await mark(round);
      for (const id of ids) assert.ok(await isHeadingShown(id), `marking the changed section shows it in ${id}`);

      const shown = await offsets();
      await mark(other);
      assert.deepEqual(await offsets(), shown, 'a mark in the explorer scrolls no alternative');
    },
  );
