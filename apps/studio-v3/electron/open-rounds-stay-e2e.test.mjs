import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import {
  BOTH,
  chipSettled,
  CLUB,
  copyOf,
  openProduct,
  roundIds,
  roundShown,
  SHOP,
  writeRound,
} from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const SECOND_PAGE = {
  'pages/zweite/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite' }),
  'pages/zweite/content.html': '<section data-section="dort" data-name="Dort"><h1>Dort</h1></section>',
  'pages/zweite/content.css': '',
};

const PRODUCTS = [
  { name: 'shop', files: SHOP, id: 'filter', label: 'Filter', other: 'Regal' },
  { name: 'club', files: CLUB, id: 'spieltag', label: 'Spieltag', other: 'Verein' },
];

for (const { name, files, id, label, other } of PRODUCTS) {
  test(`the variants stay on the canvas when the mark is cleared (${name})`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, { ...files, ...SECOND_PAGE });
    const { page, canvas, framesOf, shot } = app;
    const button = (text) => page.getByRole('button', { name: text, exact: true });
    const row = sectionRowsIn(page, label).first();
    const marked = () =>
      page
        .locator('et-tree[aria-label="Aufbau"] [aria-selected="true"] .et-tree-node-label span[title]')
        .allInnerTexts();
    const isMarked = (wanted) =>
      waitFor(async () => (await marked()).join() === wanted, `"${wanted}" is what „Aufbau“ marks`, 10_000);
    const context = () => page.locator('et-chat-panel').getByText('Im Kontext:').innerText();
    const rounds = async () => (await framesOf()).filter(({ id: frame }) => frame.startsWith('section:'));
    const roundsGone = (why) => waitFor(async () => !(await rounds()).length, `the variants go: ${why}`, 20_000);
    const shown = () => roundShown(app, { id, alternatives: ['a', 'b'], devices: BOTH });
    const chip = `section:${id}:r1:b:desktop`;
    const chipB = page.locator(`[data-chip="${chip}"] [role="button"]`);

    const standing = () =>
      canvas()
        .locator('[data-frame-box]')
        .evaluateAll((all) =>
          all.map((frame) => ({
            id: frame.dataset.frameBox,
            box: frame.getBoundingClientRect().toJSON(),
            isSame: [frame, ...frame.querySelectorAll('[data-section]')].every((element) => element.h47Tag === true),
          })),
        );
    const tag = () =>
      canvas()
        .locator('[data-frame-box], [data-frame-box] [data-section]')
        .evaluateAll((all) => all.forEach((element) => (element.h47Tag = true)));
    const clickVoid = async () => {
      const area = await page.locator('et-canvas').boundingBox();
      const taken = await Promise.all(
        [...(await canvas().locator('[data-frame-box]').all()), ...(await page.locator('[data-chip]').all())].map(
          (one) => one.boundingBox(),
        ),
      );
      const isFree = ({ x, y }) =>
        taken.every(
          (box) =>
            !box || x < box.x - 12 || x > box.x + box.width + 12 || y < box.y - 12 || y > box.y + box.height + 12,
        );
      const spots = [0.5, 0.4, 0.6, 0.3, 0.7].flatMap((down) =>
        Array.from({ length: 60 }, (_, step) => ({
          x: area.x + 30 + (step * (area.width - 60)) / 59,
          y: area.y + area.height * down,
        })),
      );
      const spot = spots.find(isFree);
      assert.ok(spot, 'the canvas has an empty place');
      await page.mouse.click(spot.x, spot.y);
    };
    const staysWhile = async (what, clear) => {
      await chipSettled(app, chip);
      await tag();
      const before = await standing();
      assert.ok(before.every(({ isSame }) => isSame));
      await clear();
      await isMarked('');
      await waitFor(async () => !(await context()).includes(label), 'the chat is about the page', 10_000);
      await page.waitForTimeout(1500);
      assert.deepEqual(await standing(), before, `${what}: every frame stands as before`);
    };

    await writeRound(app.product, `${id}-round-1`, { a: copyOf(files, id), b: copyOf(files, id) });
    await row.click();
    await shown();
    await button('Einpassen').click();
    await isMarked(label);
    await chipSettled(app, chip);
    await shot(`${name}-1-before`);

    await staysWhile('a click on the empty canvas', clickVoid);
    await shot(`${name}-2-after-click`);

    await row.click();
    await isMarked(label);
    await staysWhile('Escape', () => page.keyboard.press('Escape'));

    await chipB.click();
    await isMarked(label);
    await button('Übernehmen').waitFor();
    await staysWhile('a click on the empty canvas with a variant chosen', clickVoid);
    assert.equal(await button('Übernehmen').count(), 0, 'nothing is chosen');

    await sectionRowsIn(page, other).first().click();
    await isMarked(other);
    await roundsGone('another part is marked');

    await row.click();
    await shown();
    await button('Einpassen').click();
    await staysWhile('a click on the empty canvas', clickVoid);
    await pageRowIn(page, 'Zweite').click();
    await canvas().locator('[data-frame-box="page:desktop"] [data-section="dort"]').waitFor();
    await roundsGone('another page is open');
    await pageRowIn(page, 'Startseite').click();
    await canvas().locator(`[data-frame-box="page:desktop"] [data-section="${id}"]`).waitFor();
    await page.waitForTimeout(1500);
    assert.deepEqual(await rounds(), [], 'the page comes back without the variants');

    await row.click();
    await shown();
    await button('Einpassen').click();
    await staysWhile('a click on the empty canvas', clickVoid);
    await chipB.click();
    await button('Übernehmen').click();
    await roundsGone('one is picked');
    await clickVoid();
    await isMarked('');
    await stepButtonsOf(page).undo.click();
    await shown();
    await isMarked(label);
    assert.deepEqual(
      (await rounds()).map((frame) => frame.id).sort(),
      roundIds(id, ['a', 'b'], BOTH).sort(),
      'the undo brings the round back',
    );
    await shot(`${name}-3-after-undo`);
  });
}
