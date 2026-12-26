import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { dragScrollbar } from './fixtures/drag-scrollbar.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const TEAM = {
  'pages/team/page.json': '{ "free": true, "split": true, "name": "Mannschaft" }',
  'pages/team/content.html': `<section class="leute" data-section="leute" data-name="Leute"><h1>Unser Team</h1></section>
<section class="anfahrt" data-section="anfahrt" data-name="Anfahrt"><h2>So findest du uns</h2></section>
<section class="ende" data-section="ende" data-name="Ende"><h2>Bis bald</h2></section>`,
  'pages/team/content.css':
    '.leute, .anfahrt, .ende { box-sizing: border-box; height: 150px; padding: 32px; } .leute { background: rgb(255, 246, 214); } .anfahrt { background: rgb(214, 236, 255); } @media (max-width: 600px) { .leute { height: 500px; } .anfahrt { height: 320px; } .ende { height: 900px; } }',
};
/** The heights on the phone; on the desktop every section is low, so the phone page is longer than the frame beside it. */
const heightsOf = (heights) =>
  Object.entries(heights)
    .map(
      ([id, height]) =>
        ` [data-section="${id}"] { box-sizing: border-box; height: 150px; min-height: 0; } @media (max-width: 600px) { [data-section="${id}"] { height: ${height}px; } }`,
    )
    .join('');
const productOf = (files, heights) => ({
  ...files,
  ...TEAM,
  'pages/start/page.html': files['pages/start/page.html'].replace(
    /data-section="(?:kopf|fuss|leiste)"/gu,
    '$& data-shared',
  ),
  'pages/start/page.css': `${files['pages/start/page.css']} body { box-sizing: border-box; min-height: 844px; } @media (max-width: 600px) { body { padding-bottom: 900px; } }${heightsOf(heights)}`,
});

const STICKY_SHOP = {
  ...SHOP,
  'pages/start/page.css': SHOP['pages/start/page.css'].replace('padding-top: 72px;', ''),
  'elements/kopf/kopf.css': SHOP['elements/kopf/kopf.css'].replace(
    'position: fixed; inset: 0 0 auto;',
    'position: sticky; top: 0;',
  ),
};

const CASES = [
  {
    name: 'shop with a sticky header',
    files: productOf(STICKY_SHOP, { regal: 500, fuss: 320 }),
    onTeam: false,
    start: ['regal', 'fuss'],
    header: 72,
    bar: false,
  },
  { name: 'shop', files: productOf(SHOP, { regal: 500, fuss: 320 }), start: ['regal', 'fuss'], header: 72, bar: false },
  {
    name: 'club',
    files: productOf(CLUB, { spieltag: 500, verein: 320 }),
    start: ['spieltag', 'verein'],
    header: 0,
    bar: true,
  },
];

const rowOf = (id) => id[0].toUpperCase() + id.slice(1);
const round = {
  html: '<h2>Neue Fassung</h2><p>Jeden Samstag um zehn</p>',
  css: ':host { display: block; box-sizing: border-box; height: 320px; padding: 32px; background: rgb(190, 225, 200); } h2, p { margin: 0; }',
};

/** Where the phone page is scrolled to and where a section stands on its screen, in the page's own pixels. */
const phoneOf = ({ canvas }, id) =>
  canvas()
    .locator('[data-frame-box="page:phone"]')
    .evaluate((box, section) => {
      const scroller = box.querySelector('[data-frame-scroll]');
      const screen = scroller.getBoundingClientRect();
      const scale = screen.width / scroller.offsetWidth;
      const rect = box.querySelector(`[data-section="${section}"]`).getBoundingClientRect();
      const bar = box.querySelector('[data-section="leiste"]')?.getBoundingClientRect();
      // Without `+ 0` a gap just below zero rounds to -0, which deepEqual tells apart from 0.
      const pixelsOf = (length) => Math.round(length / scale) + 0;

      return {
        offset: Math.round(scroller.scrollTop),
        top: pixelsOf(rect.top - screen.top),
        bottom: pixelsOf(rect.bottom - screen.top),
        room: pixelsOf((bar?.top ?? screen.bottom) - screen.top),
        barGap: pixelsOf(screen.bottom - (bar?.bottom ?? screen.bottom)),
      };
    }, id);

for (const { name, files, start, header, bar, onTeam = true } of CASES) {
  for (const [pageId, [first, last]] of Object.entries({ start, ...(onTeam ? { team: ['leute', 'anfahrt'] } : {}) })) {
    test(
      `choosing a section scrolls the phone page only when it is not fully visible (${name}, ${pageId})`,
      { timeout: 420_000 },
      async (t) => {
        const app = await openProduct(t, files);
        await app.page.setViewportSize({ width: 2400, height: 1200 });
        if (pageId !== 'start') await app.pick('Mannschaft');
        const phone = app.canvas().locator('[data-frame-box="page:phone"]');
        await phone.locator(`[data-section="${last}"]`).waitFor({ timeout: 90_000 });
        const settled = async (id) => {
          await app.page.waitForTimeout(700);

          return phoneOf(app, id);
        };
        const choose = async (id) => {
          await app.pick(rowOf(id));

          return settled(id);
        };
        const isVisible = ({ top, bottom, room }) => top >= header && bottom <= room;

        const atRest = await settled(first);
        assert.equal(atRest.offset, 0);
        assert.equal(atRest.room < 844, bar, 'the bottom bar is over the page');
        assert.equal(atRest.barGap, 0, 'the bar stands at the bottom edge of the frame');
        assert.ok(isVisible(atRest), JSON.stringify(atRest));
        assert.deepEqual(await choose(first), atRest, `${first} is visible, the page stays at its top`);

        assert.ok(!isVisible(await settled(last)));
        const jumped = await choose(last);
        assert.equal(jumped.top, header, `${last} stands right below the header`);
        assert.ok(jumped.offset > 0);

        assert.equal((await choose(first)).top, header, `${first} stands right below the header again`);

        await dragScrollbar(app.page, { frame: phone, distance: 60 });
        const scrolled = await settled(last);
        assert.ok(scrolled.offset > 0 && isVisible(scrolled), JSON.stringify(scrolled));
        assert.deepEqual(await choose(last), scrolled, `${last} is visible, the page stays where it is`);

        const folder = join(app.product, 'pages', pageId, `${last}-round-1`);
        await mkdir(folder, { recursive: true });
        for (const id of ['a', 'b', 'c']) {
          await writeFile(join(folder, `${id}.html`), round.html);
          await writeFile(join(folder, `${id}.css`), round.css);
          await writeFile(
            join(folder, `${id}.json`),
            JSON.stringify({ name: `Fassung ${id}`, why: 'Weil.', recommended: id === 'a', replace: true }),
          );
        }
        const chip = app.page.locator('[data-chip*=":r1:b:desktop"] [role="button"]');
        await chip.waitFor({ timeout: 60_000 });
        assert.deepEqual(await settled(last), scrolled, 'the page stays when the round arrives');
        await chip.click();
        await app.page.getByRole('button', { name: 'Übernehmen' }).click();
        await waitFor(
          () =>
            phone
              .locator(`[data-section="${last}"]`)
              .evaluate(
                (section) =>
                  section.innerText.includes('Neue Fassung') &&
                  getComputedStyle(section).backgroundColor === 'rgb(190, 225, 200)',
              ),
          'the pick is on the page with its look',
          60_000,
        );
        assert.deepEqual(await settled(last), scrolled, 'the page stays when the alternative is picked');
        await app.shot(`reveal-${name.replaceAll(' ', '-')}-${pageId}-picked`);
      },
    );
  }
}
