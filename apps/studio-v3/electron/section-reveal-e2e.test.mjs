import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { drawingFrameOf, waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, CLUB, copyOf, openProduct, roundShown, SHOP, writeRound } from './fixtures/split-canvas.mjs';
import { componentRowsIn, pageRowIn, partVariantsRowIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';

const furtherPage = (name, section, set) => ({
  'pages/team/page.json': JSON.stringify({ free: true, split: true, name }),
  'pages/team/content.html': `<section class="leute" data-section="leute" data-name="Leute"><h1>${name}</h1></section>
<section class="mitte" data-section="mitte" data-name="Mitte"><h2>Dazwischen</h2></section>
<section class="ziel" data-section="ziel" data-name="${section}"><h2>${section}</h2>@for (one of ${set}(); track one.titel) {<p>{{ one.titel }}</p>}</section>
<section class="ende" data-section="ende" data-name="Ende"><h2>Bis bald</h2></section>`,
  'pages/team/content.css':
    '.leute, .mitte, .ziel, .ende { box-sizing: border-box; padding: 32px; } .leute, .mitte { height: 900px; } .ziel { min-height: 400px; background: rgb(214, 236, 255); } .ende { height: 900px; } @media (max-width: 600px) { .leute { height: 1400px; } .ende { height: 400px; } }',
  'pages/team/changes.json': JSON.stringify({ asked: ['ziel'] }),
  [`data/${set}.json`]: JSON.stringify({ name: set, fields: { titel: 'Titel' }, rows: [{ titel: 'Eins' }] }),
});

const CASES = [
  {
    name: 'shop',
    files: { ...SHOP, ...furtherPage('Kurse', 'Termine', 'kurse') },
    set: 'kurse',
    round: 'regal',
    plain: 'fuss',
    component: 'sorte',
  },
  {
    name: 'club',
    files: { ...CLUB, ...furtherPage('Werkschau', 'Arbeiten', 'stuecke') },
    set: 'stuecke',
    round: 'verein',
    plain: 'spieltag',
    component: 'spiel',
  },
];
/** Clicks the data set `set` in „Daten“, then the place `label` in „Verwendet“. */
const openUse = async (page, set, label) => {
  for (const [tree, title] of [
    ['Daten', set],
    ['Verwendet', label],
  ])
    await page
      .locator(`et-tree[aria-label="${tree}"] .et-tree-node-label`)
      .filter({ has: page.locator(`[title="${title}"]`) })
      .first()
      .click();
};
const rowOf = (id) => id[0].toUpperCase() + id.slice(1);

for (const { name, files, set, round, plain, component } of CASES.slice(0, 1)) {
  const pageName = JSON.parse(files['pages/team/page.json']).name;
  const section = files['pages/team/content.html'].match(/data-section="ziel" data-name="([^"]+)"/u)[1];

  test(
    `a chosen section comes into view: data board, explorer and canvas (${name})`,
    { timeout: 420_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const { page } = app;
      await page.setViewportSize({ width: 1440, height: 900 });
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
            tools: canvas.bottomToolsHeight(),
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
      const entriesInView = async (section) => {
        const { top, bottom, left, right, frameTop, frameLeft, tools } = await viewOf();
        const entries = await app
          .canvas()
          .locator(`${section} [data-set="${set}"]`)
          .evaluateAll((all) => all.map((element) => element.getBoundingClientRect().toJSON()));

        return (
          entries.length > 0 &&
          entries.every(
            (box) =>
              box.height > 0 &&
              box.top + frameTop >= top &&
              box.bottom + frameTop <= bottom - tools &&
              box.left + frameLeft >= left &&
              box.right + frameLeft <= right,
          )
        );
      };
      const showsEntries = async (section, what) => {
        await waitFor(() => entriesInView(section), what, 20_000).catch(async (error) => {
          await app.shot(`reveal-${name}-failed`);
          throw new Error(`${error.message}: ${JSON.stringify([await viewOf(), await boxOf(section)])}`);
        });
        await page.waitForTimeout(1500);
        assert.ok(await entriesInView(section), `${what} and stay there`);
      };
      const outline = page.locator('et-tree[aria-label="Aufbau"]');
      const returnsOnSecondClick = async (label, selector) => {
        await label.click();
        await app.canvas().locator(selector).waitFor({ timeout: 30_000 });
        await page.waitForTimeout(1500);
        await page.evaluate(() => {
          const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
          canvas.viewMoved = true;
          canvas.ty.set(-20_000);
        });
        await page.waitForTimeout(300);
        assert.ok(!(await isAtTop(selector)), `f: ${selector} is away before the second click`);
        await label.click();
        await atTop(selector, `f: a second click on the same row brings ${selector} back`);
      };
      const plainSection = `[data-frame-box="page:desktop"] [data-section="${plain}"]`;
      await outline.locator('.et-tree-node[aria-expanded]').first().waitFor({ timeout: 60_000 });
      const plainRow = sectionRowsIn(page, rowOf(plain));
      await plainRow.locator('xpath=..').locator('.et-tree-node-chevron').first().click();
      await returnsOnSecondClick(plainRow, plainSection);
      const inside = outline.locator('.et-tree-node[aria-level="2"]:not(:has([role="img"])) .et-tree-node-label');
      assert.ok(await inside.count(), 'f: the second click folds nothing away');
      await returnsOnSecondClick(inside.first(), plainSection);
      await returnsOnSecondClick(pageRowIn(page, 'Startseite'), '[data-frame-box="page:desktop"]');
      const aloneFrame = `[data-frame-box="${drawingFrameOf(component)}"]`;
      await returnsOnSecondClick(componentRowsIn(page, rowOf(component)).first(), aloneFrame);
      await returnsOnSecondClick(outline.locator('.et-tree-node-label').first(), aloneFrame);
      await app.shot(`reveal-${name}-f`);
      await pageRowIn(page, 'Startseite').click();

      await writeRound(app.product, `${round}-round-1`, {
        a: { ...copyOf(files, round), recommended: true },
        b: copyOf(files, round),
      });
      await partVariantsRowIn(page).click();
      await roundShown(app, { id: round, alternatives: ['a', 'b'], devices: BOTH });

      const desktopSection = '[data-frame-box="page:desktop"] [data-section="ziel"]';
      const jump = () => openUse(page, set, `${pageName} · ${section}`);
      const phoneSection = '[data-frame-box="page:phone"] [data-section="ziel"]';
      const device = (label) => page.getByRole('radio', { name: label, exact: true });
      const frameOf = (id) =>
        app
          .canvas()
          .locator(`[data-frame-box="page:${id}"]`)
          .evaluate((box) => ({
            height: box.offsetHeight,
            scrolled: box.querySelector('[data-frame-scroll]')?.scrollTop ?? 0,
          }));

      await jump();
      await showsEntries(desktopSection, 'a: the entries on the other page are in view');
      assert.deepEqual(await frameOf('phone'), await frameOf('desktop'), 'a: both frames show their whole page');
      const lower = (await boxOf(phoneSection)).top - (await boxOf(desktopSection)).top;
      assert.ok(lower > 100, `a: the section stands lower on the phone (${lower})`);
      await app.shot(`reveal-${name}-a`);

      await device('Mobil').click();
      await page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).ty.set(0));
      await page.waitForTimeout(300);
      assert.ok(!(await entriesInView(phoneSection)), 'a: the entries on the phone are away before the jump');
      await jump();
      await showsEntries(phoneSection, 'a: the entries on the phone are in view');
      assert.equal((await frameOf('phone')).scrolled, 0, 'a: the phone page does not scroll');
      await app.shot(`reveal-${name}-a-phone`);
      await device('Desktop').click();

      await page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).ty.set(300));
      await page.waitForTimeout(300);
      assert.ok(!(await entriesInView(desktopSection)), 'b: the entries are away before the second jump');
      await jump();
      await showsEntries(desktopSection, 'b: the entries on the shown page are in view');
      await app.shot(`reveal-${name}-b`);

      const roundFrame = `[data-frame-box="section:${round}:r1:a:desktop"]`;
      const putAway = async () => {
        await componentRowsIn(page, rowOf(component)).first().click();
        await waitFor(async () => (await app.canvas().locator(roundFrame).count()) === 0, 'the round is put away');
        await pageRowIn(page, 'Startseite').click();
        await app.canvas().locator('[data-frame-box="page:desktop"]').waitFor();
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await page.waitForTimeout(500);
      };
      const clickOnCanvas = async (id) => {
        const spot = await app.canvas().locator(`[data-frame-box="page:desktop"] [data-section="${id}"]`).boundingBox();
        await page.mouse.click(spot.x + spot.width / 2, spot.y + Math.min(60, spot.height / 2));
        await page.waitForTimeout(1500);
      };
      const placeClose = async (id) => {
        await page.evaluate(() => {
          const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
          canvas.scale.set(0.5);
          canvas.tx.set(0);
          canvas.ty.set(0);
        });
        await page.waitForTimeout(300);
        const view = await viewOf();
        const box = await boxOf(`[data-frame-box="page:desktop"] [data-section="${id}"]`);
        await page.evaluate(
          ({ x, y }) => {
            const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
            canvas.tx.set(x);
            canvas.ty.set(y);
          },
          { x: view.left + 24 - box.left, y: view.bottom - 220 - box.top },
        );
        await page.waitForTimeout(300);
      };
      const unmoved = async (act, what) => {
        const before = await viewOf();
        await act();
        const after = await viewOf();
        assert.deepEqual([after.tx, after.ty], [before.tx, before.ty], what);
      };

      await pageRowIn(page, 'Startseite').click();
      await partVariantsRowIn(page).click();
      await atTop(roundFrame, 'c: the explorer click shows the round');
      await putAway();
      await partVariantsRowIn(page).click();
      await atTop(roundFrame, 'c: the explorer click brings the round back into view');
      await app.shot(`reveal-${name}-c`);

      await putAway();
      await page.evaluate(() => {
        const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
        canvas.viewMoved = true;
        canvas.scale.set(1);
        canvas.tx.set(0);
        canvas.ty.set(0);
      });
      await partVariantsRowIn(page).click();
      await atTop(roundFrame, 'e: the explorer click shows the head of a round wider than the view');
      const scale = await page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).scale());
      assert.equal(scale, 1, 'e: the zoom is kept');
      const { left, right } = await viewOf();
      const frames = await app
        .canvas()
        .locator(`[data-frame-box^="section:${round}:r1:"][data-frame-box$=":desktop"]`)
        .evaluateAll((boxes) => boxes.map((box) => box.getBoundingClientRect().toJSON()));
      const width = Math.max(...frames.map((box) => box.right)) - Math.min(...frames.map((box) => box.left));
      assert.ok(width > right - left, `e: the round is wider than the view (${width} > ${right - left})`);
      await app.shot(`reveal-${name}-e`);

      await putAway();
      await unmoved(() => clickOnCanvas(plain), 'a canvas click without a round keeps the view');
      await placeClose(plain);
      await unmoved(() => clickOnCanvas(plain), 'a canvas click without a round keeps a close view');

      await partVariantsRowIn(page).click();
      await atTop(roundFrame, 'the round is open again');
      await page.keyboard.press('Escape');
      await placeClose(round);
      const close = await viewOf();
      await clickOnCanvas(round);
      const moved = await viewOf();
      assert.notDeepEqual([moved.tx, moved.ty], [close.tx, close.ty], 'c: the round was off screen');
      await atTop(
        `${roundFrame} [data-section="${round}"]`,
        'c: a canvas click brings the changed section of a round that is off screen into view',
      );

      await putAway();
      const row = await partVariantsRowIn(page).elementHandle();
      const panned = await row.evaluate(async (label) => {
        const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
        label.click();
        for (let tries = 0; tries < 200 && !canvas.reveal(); tries++) await new Promise((done) => setTimeout(done));
        const waiting = !!canvas.reveal() && canvas.reveal() !== canvas.settledReveal;
        canvas
          .viewport()
          .nativeElement.dispatchEvent(new WheelEvent('wheel', { deltaX: 160, bubbles: true, cancelable: true }));

        return { waiting, tx: canvas.tx(), ty: canvas.ty() };
      });
      assert.ok(panned.waiting, 'the pan comes while the reveal waits');
      await waitFor(async () => (await app.canvas().locator(roundFrame).count()) === 1, 'the round is back');
      await page.waitForTimeout(1500);
      const kept = await viewOf();
      assert.deepEqual([kept.tx, kept.ty], [panned.tx, panned.ty], 'the pan after the click is not undone');

      const further = join(app.product, 'pages', 'team', 'ziel-round-1');
      await mkdir(further, { recursive: true });
      const [alternative] = files['pages/team/content.html'].match(/<section class="ziel".*<\/section>/u);
      for (const id of ['a', 'b']) {
        await writeFile(join(further, `${id}.html`), alternative);
        await writeFile(join(further, `${id}.css`), '.ziel { min-height: 500px; background: rgb(214, 236, 255); }');
        await writeFile(join(further, `${id}.json`), JSON.stringify({ name: id.toUpperCase(), why: 'Weil.' }));
      }
      await page.waitForTimeout(1500);
      const furtherRound = '[data-frame-box="section:ziel:r1:a:desktop"]';
      await jump();
      await showsEntries(desktopSection, 'd: the jump shows the entries on the page');
      assert.equal(await app.canvas().locator(furtherRound).count(), 0, 'd: the jump opens no round');
      await partVariantsRowIn(page).click();
      await app.canvas().locator(furtherRound).waitFor({ timeout: 30_000 });
      await jump();
      await showsEntries(furtherRound, 'd: the entries in the round are in view after the jump from the data set');
      await app.shot(`reveal-${name}-d`);

      assert.deepEqual(app.errors, []);
    },
  );
}

for (const { name, files, set, round } of CASES.slice(1)) {
  const pageName = JSON.parse(files['pages/team/page.json']).name;
  const section = files['pages/team/content.html'].match(/data-section="ziel" data-name="([^"]+)"/u)[1];

  test(`the canvas takes no measure of the page shown before (${name})`, { timeout: 420_000 }, async (t) => {
    const app = await openProduct(t, files);
    const { page } = app;
    await page.setViewportSize({ width: 1440, height: 900 });
    const measured = () =>
      page.evaluate(() => {
        const canvas = window.ng.getComponent(document.querySelector('et-canvas'));

        return {
          page: canvas.held.fitKey().includes(':team:') ? 'team' : 'start',
          sections: Object.keys(canvas.sectionTops()['page:desktop'] ?? {}),
          height: canvas.layout().frames.find(({ id }) => id === 'page:desktop')?.h,
          measuredHeight: canvas.measure().heights['page:desktop'],
        };
      });
    // A measure reaches the layout with the next change detection, before the next paint: until then `height` is the one before.
    const pageOf = (id) => async () => {
      const now = await measured();

      const known = now.sections.includes(id === 'team' ? 'ziel' : round);

      return now.page === id && known && now.height === now.measuredHeight ? now : null;
    };
    const watchPins = () =>
      page.evaluate(() => {
        window.pinWatch?.disconnect();
        window.pinsSeen = [];
        const element = document.querySelector('et-canvas');
        const canvas = window.ng.getComponent(element);
        const see = () => {
          const pins = canvas.pinsOnScreen().map(({ y }) => Math.round(y));
          const seen = `${canvas.held.fitKey().includes(':team:') ? 'team' : 'start'} ${pins.join()}`.trim();
          if (window.pinsSeen.at(-1) !== seen) window.pinsSeen.push(seen);
        };
        window.pinWatch = new MutationObserver(see);
        window.pinWatch.observe(element, { subtree: true, childList: true, attributes: true });
        see();
      });
    const pinsSeen = () => page.evaluate(() => window.pinsSeen);

    const openTeam = () => openUse(page, set, `${pageName} · ${section}`);

    await app.pick(rowOf(round));
    const start = await waitFor(pageOf('start'), 'the start page is measured');

    await page.evaluate(() => {
      const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
      window.measures = [];
      canvas.heights.subscribe(({ scope, heights }) => {
        if (!scope.endsWith(':team')) return;
        // Invariant: Studio draws the new page unseen while the page before stays on the canvas; `fitKey` names the new
        // one at once, `held` the one that is shown.
        const isShown = canvas.held.fitKey().includes(':team:');
        const height = canvas.layout().frames.find(({ id }) => id === 'page:desktop')?.h;
        const sections = Object.keys(canvas.sectionTops()['page:desktop'] ?? {});
        window.measures.push({ measured: heights['page:desktop'], shown: isShown ? { height, sections } : null });
      });
    });
    await openTeam();
    const team = await waitFor(pageOf('team'), 'the other page is measured');
    const measures = await page.evaluate(() => window.measures);
    assert.ok(
      measures.some(({ shown }) => shown),
      'the switch is recorded',
    );
    assert.deepEqual(
      measures.filter(
        ({ measured, shown }) =>
          measured === start.measuredHeight || shown?.height === start.height || shown?.sections.includes(round),
      ),
      [],
      'no height and no section of the page before',
    );
    assert.ok(team.height > 2500, `the layout has the height of the other page (${team.height})`);

    await page.waitForTimeout(1500);
    const spot = await app.canvas().locator('[data-frame-box="page:desktop"] [data-section="ziel"]').boundingBox();
    await page.getByRole('button', { name: 'Kommentar (C)' }).click();
    await page.mouse.click(spot.x + spot.width / 2, spot.y + 40);
    await page.getByRole('textbox', { name: 'Kommentar', exact: true }).fill('Am Abschnitt');
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await page.locator('[data-pin][title="Am Abschnitt"]').waitFor({ timeout: 10_000 });
    await watchPins();
    const [placed] = await pinsSeen();
    assert.match(placed, /^team \d+$/u);

    await pageRowIn(page, 'Startseite').click();
    await app.pick(rowOf(round));
    await waitFor(pageOf('start'), 'the start page is back');
    await watchPins();
    await openTeam();
    await waitFor(pageOf('team'), 'the other page is back');
    await page.waitForTimeout(1000);
    const back = (await pinsSeen()).filter((seen) => /\d/u.test(seen));
    assert.deepEqual(back, [placed], 'the pin comes with its page and does not jump');

    await watchPins();
    await writeFile(
      join(app.product, 'pages/team/content.html'),
      files['pages/team/content.html'].replace('Dazwischen', 'Mittendrin'),
    );
    await waitFor(
      () => app.canvas().locator('[data-frame-box="page:desktop"]').getByText('Mittendrin').count(),
      'the edit is drawn',
    );
    await page.waitForTimeout(1000);
    assert.deepEqual(await pinsSeen(), [placed], 'the pin stays in place while the page is edited');
    await app.shot(`page-switch-${name}`);
    assert.deepEqual(app.errors, []);
  });
}
