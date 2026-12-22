import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, CLUB, copyOf, openProduct, roundShown, SHOP, writeRound } from './fixtures/split-canvas.mjs';

const furtherPage = (name, section, set) => ({
  'pages/team/page.json': JSON.stringify({ free: true, split: true, name }),
  'pages/team/content.html': `<section class="leute" data-section="leute" data-name="Leute"><h1>${name}</h1></section>
<section class="mitte" data-section="mitte" data-name="Mitte"><h2>Dazwischen</h2></section>
<section class="ziel" data-section="ziel" data-name="${section}"><h2>${section}</h2><studio-repeat set="${set}"><p><studio-field name="titel"></studio-field></p></studio-repeat></section>
<section class="ende" data-section="ende" data-name="Ende"><h2>Bis bald</h2></section>`,
  'pages/team/content.css':
    '.leute, .mitte, .ziel, .ende { box-sizing: border-box; padding: 32px; } .leute, .mitte { height: 900px; } .ziel { min-height: 400px; background: rgb(214, 236, 255); } .ende { height: 900px; }',
  [`data/${set}.json`]: JSON.stringify({ name: set, fields: { titel: 'Titel' }, rows: [{ titel: 'Eins' }] }),
});

const CASES = [
  { name: 'shop', files: { ...SHOP, ...furtherPage('Kurse', 'Termine', 'kurse') }, round: 'regal' },
  {
    name: 'club',
    files: { ...CLUB, ...furtherPage('Werkschau', 'Arbeiten', 'stuecke') },
    round: 'verein',
  },
];
const rowOf = (id) => id[0].toUpperCase() + id.slice(1);

for (const { name, files, round } of CASES) {
  const pageName = JSON.parse(files['pages/team/page.json']).name;
  const section = files['pages/team/content.html'].match(/data-section="ziel" data-name="([^"]+)"/u)[1];

  test(`a chosen section comes into view: jump from the data board (${name})`, { timeout: 420_000 }, async (t) => {
    const app = await openProduct(t, files);
    const { page } = app;
    await page.setViewportSize({ width: 1440, height: 900 });
    await writeRound(app.product, `${round}-round-1`, {
      a: { ...copyOf(files, round), recommended: true },
      b: copyOf(files, round),
    });
    await app.pick(rowOf(round));
    await roundShown(app, { id: round, alternatives: ['a', 'b'], devices: BOTH });

    const viewOf = () =>
      page.evaluate(() => {
        const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
        const { top, bottom, left, right } = canvas.viewport().nativeElement.getBoundingClientRect();
        const frame = document.querySelector('et-canvas iframe').getBoundingClientRect();

        return {
          top,
          bottom,
          left,
          right,
          frameTop: frame.top,
          frameLeft: frame.left,
          tx: canvas.tx(),
          ty: canvas.ty(),
        };
      });
    const boxOf = async (selector) => {
      const { frameTop, frameLeft } = await viewOf();
      const box = await app
        .canvas()
        .locator(selector)
        .evaluate((element) => element.getBoundingClientRect().toJSON());

      return { left: box.left + frameLeft, right: box.right + frameLeft, top: box.top + frameTop };
    };
    const isAtTop = async (selector) => {
      const view = await viewOf();
      const box = await boxOf(selector);

      return box.top >= view.top && box.top < view.top + 160 && box.left >= view.left && box.left < view.right;
    };
    const atTop = async (selector, what) => {
      await waitFor(() => isAtTop(selector), what, 20_000).catch(async (error) => {
        await app.shot(`reveal-${name}-failed`);
        throw new Error(`${error.message}: ${JSON.stringify([await viewOf(), await boxOf(selector)])}`);
      });
      await page.waitForTimeout(1500);
      assert.ok(await isAtTop(selector), `${what} and stays there`);
    };
    const desktopSection = '[data-frame-box="page:desktop"] [data-section="ziel"]';
    const jump = async () => {
      await page.getByRole('button', { name: 'Daten' }).first().click();
      await page
        .getByRole('button', { name: `${pageName} · ${section}` })
        .first()
        .click();
    };
    const phoneTop = () =>
      app
        .canvas()
        .locator('[data-frame-box="page:phone"]')
        .evaluate((box) => {
          const screen = box.querySelector('[data-frame-scroll]').getBoundingClientRect();

          return box.querySelector('[data-section="ziel"]').getBoundingClientRect().top - screen.top;
        });

    await jump();
    await atTop(desktopSection, 'a: the section of the other page is at the top');
    const phone = await phoneTop();
    assert.ok(phone > -2 && phone < 40, `a: the phone is scrolled to the section (${phone})`);
    await app.shot(`reveal-${name}-a`);

    await page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).ty.set(0));
    await page.waitForTimeout(300);
    assert.ok(!(await isAtTop(desktopSection)), 'b: the section is away before the second jump');
    await jump();
    await atTop(desktopSection, 'b: the section of the shown page is at the top');
    await app.shot(`reveal-${name}-b`);

    assert.deepEqual(app.errors, []);
  });
}
