import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn, partVariantsRowIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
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
  { name: 'shop', files: SHOP, id: 'filter', label: 'Filter', other: 'Regal', otherId: 'regal' },
  { name: 'club', files: CLUB, id: 'spieltag', label: 'Spieltag', other: 'Verein', otherId: 'verein' },
];

const standingIn = (canvas) =>
  canvas()
    .locator('[data-frame-box]')
    .evaluateAll((all) =>
      all.map((frame) => ({
        id: frame.dataset.frameBox,
        box: frame.getBoundingClientRect().toJSON(),
        isSame: [frame, ...frame.querySelectorAll('[data-section]')].every((element) => element.h47Tag === true),
      })),
    );
const tagIn = (canvas) =>
  canvas()
    .locator('[data-frame-box], [data-frame-box] [data-section]')
    .evaluateAll((all) => all.forEach((element) => (element.h47Tag = true)));
const clickVoidOf = async ({ page, canvas }) => {
  const area = await page.locator('et-canvas').boundingBox();
  const taken = await Promise.all(
    [...(await canvas().locator('[data-frame-box]').all()), ...(await page.locator('[data-chip]').all())].map((one) =>
      one.boundingBox(),
    ),
  );
  const isFree = ({ x, y }) =>
    taken.every(
      (box) => !box || x < box.x - 12 || x > box.x + box.width + 12 || y < box.y - 12 || y > box.y + box.height + 12,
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
const markedIn = async (page) =>
  (
    await page
      .locator('et-tree[aria-label="Aufbau"] [aria-selected="true"] .et-tree-node-label span[title]')
      .allInnerTexts()
  ).join();

for (const { name, files, id, label, other } of PRODUCTS) {
  test(`the variants stay on the canvas when the mark is cleared (${name})`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, { ...files, ...SECOND_PAGE });
    const { page, canvas, framesOf, shot } = app;
    const button = (text) => page.getByRole('button', { name: text, exact: true });
    const row = sectionRowsIn(page, label).first();
    const variants = partVariantsRowIn(page);
    const isMarked = (wanted) =>
      waitFor(async () => (await markedIn(page)) === wanted, `"${wanted}" is what „Aufbau“ marks`, 10_000);
    const context = () => page.locator('et-chat-panel').getByText('Im Kontext:').innerText();
    const rounds = async () => (await framesOf()).filter(({ id: frame }) => frame.startsWith('section:'));
    const roundsGone = (why) => waitFor(async () => !(await rounds()).length, `the variants go: ${why}`, 20_000);
    const shown = () => roundShown(app, { id, alternatives: ['a', 'b'], devices: BOTH });
    const chip = `section:${id}:r1:b:desktop`;
    const chipB = page.locator(`[data-chip="${chip}"] [role="button"]`);

    const clickVoid = () => clickVoidOf(app);
    const staysWhile = async (what, clear) => {
      await chipSettled(app, chip);
      await tagIn(canvas);
      const before = await standingIn(canvas);
      assert.ok(before.every(({ isSame }) => isSame));
      await clear();
      await isMarked('');
      await waitFor(async () => !(await context()).includes(label), 'the chat is about the page', 10_000);
      await page.waitForTimeout(1500);
      assert.deepEqual(await standingIn(canvas), before, `${what}: every frame stands as before`);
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
    await page.waitForTimeout(1500);
    await shown();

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

    await variants.click();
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

for (const { name, files, id, label, other, otherId } of PRODUCTS) {
  test(`the variants of the page stay while its sections are marked (${name})`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, files);
    const { page, product, canvas, framesOf, shot, errors } = app;
    const chip = 'r2:a:desktop';
    const ready = (frameId) =>
      waitFor(
        async () => (await framesOf()).some((frame) => frame.id === frameId && frame.ready),
        `${frameId} is drawn`,
      );
    const clickSection = async (section) => {
      const box = await canvas().locator(`[data-frame-box="page:desktop"] [data-section="${section}"]`).boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    const contextIs = (wanted) =>
      waitFor(
        async () => (await page.locator('et-chat-panel').getByText('Im Kontext:').innerText()).includes(wanted),
        `the chat is about "${wanted}"`,
        10_000,
      );
    const row = (text) => sectionRowsIn(page, text).first();

    const variant = (text) => ({
      free: true,
      files: { html: `<section data-section="ganz" data-name="Ganz"><h2>${text}</h2></section>`, css: '' },
    });
    await writeRound(product, 'layouts-round-2', { a: variant('Ganz neu'), b: variant('Ganz anders') });
    await ready(chip);
    await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
    await chipSettled(app, chip);
    await tagIn(canvas);
    const before = await standingIn(canvas);
    assert.equal(before.filter((frame) => /^r2:[ab]:/u.test(frame.id)).length, 4);
    await shot(`${name}-page-1-before`);

    const steps = [
      { what: 'a click on a section', mark: () => clickSection(id), is: label },
      { what: 'a click on another section', mark: () => clickSection(otherId), is: other },
      { what: 'a click on the empty canvas', mark: () => clickVoidOf(app), is: '' },
      { what: 'a click on a row of „Aufbau“', mark: () => row(label).click(), is: label, jumps: true },
      { what: 'a click on another row of „Aufbau“', mark: () => row(other).click(), is: other, jumps: true },
      { what: 'Escape', mark: () => page.keyboard.press('Escape'), is: '' },
    ];
    const inOrder = (frames) =>
      frames.toSorted((a, b) => a.box.y - b.box.y || a.box.x - b.box.x).map(({ id: frame, isSame }) => [frame, isSame]);
    let last = before;
    for (const [at, { what, mark, is, jumps }] of steps.entries()) {
      await mark();
      await waitFor(async () => (await markedIn(page)) === is, `${what}: "${is}" is what „Aufbau“ marks`, 10_000);
      await contextIs(is || 'Startseite');
      await page.waitForTimeout(1500);
      await shot(`${name}-page-${at + 2}`);
      const now = await standingIn(canvas);
      if (jumps) assert.deepEqual(inOrder(now), inOrder(before), `${what}: the jump keeps every frame in its order`);
      else assert.deepEqual(now, last, `${what}: every frame stands as before`);
      last = now;
    }

    await writeRound(product, `${id}-round-1`, { a: copyOf(files, id), b: copyOf(files, id) });
    await roundShown(app, { id, alternatives: ['a', 'b'], devices: BOTH });
    assert.ok(!(await framesOf()).some((frame) => frame.id.startsWith('r2:')), 'the section shows its own variants');
    await shot(`${name}-page-8-both-open`);
    await row(other).click();
    await page.waitForTimeout(1500);
    assert.ok(!(await framesOf()).some((frame) => frame.id.startsWith('r2:')), 'the variants of the section stay');
    await row('2 Varianten').click();
    await ready(chip);
    assert.ok(
      !(await framesOf()).some((frame) => frame.id.startsWith('section:')),
      'the variants of the page are back',
    );
    const unfoldedRows = () =>
      page.locator('et-tree[aria-label="Aufbau"] .et-tree-node[aria-expanded="true"]').allInnerTexts();
    for (const [what, mark] of [
      ['a click on it', () => clickSection(id)],
      ['a click on its row', () => row(label).click()],
    ]) {
      await row(other).click();
      await page.waitForTimeout(1500);
      const open = (await framesOf()).map((frame) => frame.id).sort();
      const unfolded = await unfoldedRows();
      await mark();
      await waitFor(async () => (await markedIn(page)) === label, `${what} marks the section`, 10_000);
      await page.waitForTimeout(1500);
      const now = (await framesOf()).map((frame) => frame.id).sort();
      assert.deepEqual(now, open, `${what} opens and closes nothing`);
      assert.deepEqual(await unfoldedRows(), unfolded, `${what} folds no row`);
    }
    await shot(`${name}-page-9-marked`);
    await partVariantsRowIn(page).click();
    await roundShown(app, { id, alternatives: ['a', 'b'], devices: BOTH });
    await shot(`${name}-page-10-opened`);
    assert.deepEqual(errors, []);
  });
}

const SECTIONS = [
  { name: 'shop', files: SHOP, id: 'filter', label: 'Filter', other: 'Regal', otherId: 'regal', piece: 'li' },
  {
    name: 'club',
    files: CLUB,
    id: 'verein',
    label: 'Verein',
    other: 'Spieltag',
    otherId: 'spieltag',
    piece: 'article',
  },
];

for (const { name, files, id, label, other, otherId, piece } of SECTIONS) {
  test(`the variants of a section stay while something else is marked (${name})`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, files);
    const { page, product, canvas, framesOf, shot, errors } = app;
    const chip = `section:${id}:r1:a:desktop`;
    const row = (text) => sectionRowsIn(page, text).first();
    const context = () => page.locator('et-chat-panel').getByText('Im Kontext:').innerText();
    const clickIn = async (selector) => {
      const box = await canvas()
        .locator(`[data-frame-box="page:desktop"] [data-section="${otherId}"] ${selector}`)
        .first()
        .boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    const zoom = () => page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).scale());

    await writeRound(product, `${id}-round-1`, { a: copyOf(files, id), b: copyOf(files, id) });
    await roundShown(app, { id, alternatives: ['a', 'b'], devices: BOTH });
    await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
    await chipSettled(app, chip);
    await tagIn(canvas);
    const before = await standingIn(canvas);
    const scale = await zoom();
    await shot(`${name}-section-1-before`);

    const steps = [
      { what: 'a click on another section', mark: () => clickIn(':is(h1, h2)'), says: other },
      { what: 'a click on a component in it', mark: () => clickIn(piece), says: `${other} ›` },
      { what: 'a click on the empty canvas', mark: () => clickVoidOf(app), says: 'Startseite' },
      { what: 'a click on the page', mark: () => pageRowIn(page, 'Startseite').click(), says: 'Startseite' },
      { what: 'a click on another row of „Aufbau“', mark: () => row(other).click(), says: other, jumps: true },
      { what: 'Escape', mark: () => page.keyboard.press('Escape'), says: 'Startseite' },
    ];
    let last = before;
    for (const [at, { what, mark, says, jumps }] of steps.entries()) {
      await mark();
      await page.waitForTimeout(1500);
      await shot(`${name}-section-${at + 2}`);
      const said = await context();
      assert.ok(said.includes(says) && !said.includes(label), `${what}: the chat says "${said}"`);
      const now = await standingIn(canvas);
      if (jumps)
        assert.deepEqual(
          now.map(({ id: frame, isSame }) => [frame, isSame]).sort(),
          before.map(({ id: frame, isSame }) => [frame, isSame]).sort(),
          `${what}: every frame is still there`,
        );
      else {
        assert.deepEqual(now, last, `${what}: every frame stands as before`);
        if (last === before) assert.equal(await zoom(), scale);
      }
      last = now;
    }

    await row(other).click();
    await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
    await waitFor(async () => (await markedIn(page)) === label, 'a chosen variant marks its section', 10_000);
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
    await waitFor(async () => !(await framesOf()).some((frame) => frame.id.startsWith('section:')), 'one is picked');
    assert.deepEqual(errors, []);
  });
}
