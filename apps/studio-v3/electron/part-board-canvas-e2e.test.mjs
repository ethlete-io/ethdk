import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB as CLUB_PAGES, SHOP as SHOP_PAGES } from './fixtures/further-canvas.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const part = (id, inner) => `<studio-part ref="${id}">${inner}</studio-part>`;
const STATES = ['default', 'hover', 'focus', 'disabled'];
const PANELS = '<div aria-label="Eins">Erster Text</div><div aria-label="Zwei">Zweiter Text</div>';

const CASES = [
  {
    name: 'shop',
    files: {
      ...SHOP,
      'elements/filter/filter.html': `${SHOP['elements/filter/filter.html']}${part('filtern', 'Filtern')}${part('neu', 'Frisch')}`,
      'elements/fuss/fuss.html': `${SHOP['elements/fuss/fuss.html']}${part('reiter', PANELS)}`,
    },
    parts: {
      filtern: { name: 'Filtern', kind: 'button', appearance: { variant: 'filled' } },
      neu: { name: 'Neu', kind: 'badge', appearance: {} },
      reiter: { name: 'Reiter', kind: 'tabs', appearance: {} },
    },
    texts: { filtern: 'Filtern', neu: 'Frisch', reiter: 'Erster Text' },
    proposed: 'filtern',
    section: 'filter',
    file: 'elements/filter/filter.html',
    widest: 'reiter',
  },
  {
    name: 'club',
    files: {
      ...CLUB,
      'elements/verein/verein.html': `${CLUB['elements/verein/verein.html']}${part('fragen', PANELS)}`,
      'elements/spieltag/spieltag.html': `${CLUB['elements/spieltag/spieltag.html']}${part('karten', 'Karten kaufen')}`,
      'elements/leiste/leiste.html': `${CLUB['elements/leiste/leiste.html']}${part('mehr', 'Mehr')}`,
    },
    parts: {
      fragen: { name: 'Fragen', kind: 'accordion', appearance: {} },
      karten: { name: 'Karten', kind: 'button', appearance: { variant: 'outline' } },
      mehr: { name: 'Mehr', kind: 'button', appearance: { variant: 'filled' } },
    },
    texts: { fragen: 'Eins', karten: 'Karten kaufen', mehr: 'Mehr' },
    proposed: 'karten',
    section: 'verein',
    file: 'elements/spieltag/spieltag.html',
    usage: 'fragen',
    widest: 'fragen',
  },
];

for (const { name, files, parts, texts, proposed, section, file, usage = proposed, widest } of CASES) {
  test(`the parts board shows each part as the page draws it (${name})`, { timeout: 280_000 }, async (t) => {
    const { page, product, canvas, pick, errors } = await openProduct(t, {
      ...files,
      'parts.json': JSON.stringify({ parts, settledAt: {} }),
    });
    await waitFor(
      () => canvas().evaluate(() => !!document.querySelector('[data-frame-id="page:desktop"][data-ready]')),
      'the page',
    );
    const folder = join(product, 'parts', proposed);
    await mkdir(folder, { recursive: true });
    const looks = { a: { variant: 'tonal' }, b: { variant: 'filled', size: 'xl' } };
    await writeFile(
      join(folder, 'round-1.json'),
      JSON.stringify({
        note: 'Anders',
        replies: ['Ruhiger'],
        alternatives: Object.entries(looks).map(([id, appearance]) => ({
          id,
          name: `Fassung ${id}`,
          why: 'Weil.',
          recommended: id === 'a',
          appearance,
        })),
      }),
    );
    await waitFor(
      () => canvas().evaluate(() => !!document.querySelector('[data-frame-box*=":r1:b:"]')),
      'the round on the page',
    );
    await page.waitForTimeout(1000);
    const viewOf = () =>
      page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));

        return { scale: view.scale(), tx: view.tx(), ty: view.ty() };
      });
    const savedZooms = () =>
      page.evaluate(() => window.ng.getComponent(document.querySelector('et-studio-shell')).bridge.remembered().zooms);
    const room = await page.locator('et-canvas').boundingBox();
    const middle = [room.x + room.width / 2, room.y + room.height / 2];
    await page.mouse.move(...middle);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, 150);
    await page.keyboard.up('Control');
    await page.waitForTimeout(1500);
    const pageView = await viewOf();
    const pageZooms = await savedZooms();
    assert.ok(Object.keys(pageZooms).length > 0);

    const started = Date.now();
    await page.locator('[data-board-group="teile"]').click();
    const shot = async (step) => {
      if (shotDir) await page.screenshot({ path: join(shotDir, `board-${name}-${step}.png`) });
    };
    if (process.env['BOARD_BEFORE']) {
      await page.waitForTimeout(1500);
      await shot('before');
    }
    const rows = [...Object.keys(texts).map((id) => `${id}:current`), `${proposed}:a`, `${proposed}:b`];
    const isButton = (row) => parts[row.split(':')[0]].kind === 'button';
    const keys = rows.flatMap((row) => (isButton(row) ? STATES : ['default']).map((state) => `${row}:${state}`));
    const lookOf = (key) =>
      frameOf(key)
        .locator('[data-part-id][et-button]:not([data-studio-part-beside])')
        .first()
        .evaluate((button) => {
          const styles = [button, ...button.querySelectorAll('*')].flatMap((element) =>
            [null, '::before', '::after'].map((pseudo) => getComputedStyle(element, pseudo)),
          );

          return styles.map(({ backgroundColor, color, outline, borderColor, opacity, boxShadow }) =>
            [backgroundColor, color, outline, borderColor, opacity, boxShadow].join(),
          );
        });
    /** Whether each hover and focus cell, and no other cell, has a button with the wanted text in its state. */
    const statesForced = (wanted) => () =>
      canvas().evaluate(
        ({ keys, wanted }) =>
          keys.every((key) => {
            const [id, , state] = key.split(':');
            const box = document.querySelector(`[data-frame-box^="board:${key}:"]`);
            if (!box?.querySelector('[data-ready]') || !box.textContent.includes(wanted[id])) return false;
            const has = (selector) => !!box.querySelector(`[data-part-id="${id}"]${selector}`);

            return has(':hover') === (state === 'hover') && has(':focus-visible') === (state === 'focus');
          }),
        { keys, wanted },
      );
    const frameOf = (key) => canvas().locator(`[data-frame-box^="board:${key}:"]`);
    for (const key of keys) {
      await waitFor(
        async () =>
          (await frameOf(key).count()) === 1 &&
          (await frameOf(key).locator('[data-ready]').count()) > 0 &&
          (await frameOf(key).innerText()).includes(texts[key.split(':')[0]]),
        `${key} shows the text of the page`,
      );
    }
    t.diagnostic(`all cells after ${Date.now() - started} ms`);
    await waitFor(async () => {
      for (const key of keys) {
        const cell = await page.locator(`[data-live-cell="${key}"]`).boundingBox();
        const frame = await frameOf(key).boundingBox();
        if (!cell || !frame || cell.width < 40) return false;
        if (['x', 'y', 'width', 'height'].some((side) => Math.abs(cell[side] - frame[side]) > 2.5)) return false;
      }

      return true;
    }, 'every frame lies on its cell');
    const { scale, tx } = await viewOf();
    assert.deepEqual({ scale, tx }, { scale: 1, tx: 0 }, 'the board opens top left at 100 %');
    const endsInView = async (locator) => {
      const at = await locator.boundingBox();

      return at.x + at.width < room.x + room.width;
    };
    const columns = page.locator('et-part-board').getByText(/^(Standard|Hover|Fokus|Deaktiviert)$/u);
    const stateCells = page.locator('et-part-board [data-cell]');
    assert.ok((await columns.count()) >= 4);
    for (const locator of [...(await columns.all()), ...(await stateCells.all())]) {
      assert.ok(
        await endsInView(locator),
        `a state column ends inside the view: ${await locator.boundingBox().then(JSON.stringify)}`,
      );
    }
    const wide = frameOf(`${widest}:current:default`);
    assert.equal(await endsInView(wide), false, 'the wide part runs out to the right');
    await waitFor(statesForced(texts), 'every hover and focus cell shows its state', 20_000);
    t.diagnostic(`all states after ${Date.now() - started} ms`);
    await page.waitForTimeout(500);
    await shot('open');
    for (const row of rows.filter(isButton)) {
      const looks = await Promise.all(STATES.map((state) => lookOf(`${row}:${state}`)));
      for (const [index, state] of STATES.entries()) {
        if (index) assert.notDeepEqual(looks[index], looks[0], `${row} ${state} differs from rest`);
      }
      const boxes = await Promise.all(
        STATES.map((state) => page.locator(`[data-live-cell="${row}:${state}"]`).boundingBox()),
      );
      assert.equal(new Set(boxes.map(({ y }) => y)).size, 1, `${row} is one row`);
      const steps = boxes.slice(1).map(({ x }, index) => Math.round(x - boxes[index].x));
      assert.ok(Math.max(...steps) - Math.min(...steps) <= 1, `${row} has even gaps: ${steps}`);
    }
    for (const id of Object.keys(texts)) {
      const names = page.locator(`[data-board-part="${id}"]`).getByText(/^(Standard|Hover|Fokus|Deaktiviert)$/u);
      assert.equal(await names.count(), isButton(`${id}:`) ? 4 : 1, `${id} names each state once`);
    }

    const label = texts[proposed];
    const edited = [...label].reverse().join('');
    const sizeOfCells = () =>
      page.locator('[data-live-cell]').evaluateAll((cells) => cells.map((cell) => cell.getAttribute('style')));
    const sizes = await sizeOfCells();
    const source = join(product, file);
    await writeFile(source, (await readFile(source, 'utf8')).replaceAll(label, edited));
    await waitFor(statesForced({ ...texts, [proposed]: edited }), 'the states again after an edit of the page', 30_000);
    assert.deepEqual(await sizeOfCells(), sizes, 'the edit kept every size');

    const reaches = async (how, scroll) => {
      await page.mouse.move(...middle);
      await scroll();
      await waitFor(() => endsInView(wide), `${how} reaches the right end of the wide part`, 10_000);
      await shot(how);
      await page.mouse.move(...middle);
      await page.mouse.wheel(-20_000, 0);
      await waitFor(async () => (await viewOf()).tx === 0, `back at the left after ${how}`, 10_000);
    };
    await reaches('wheel', () => page.mouse.wheel(20_000, 0));
    await reaches('shift-wheel', async () => {
      await page.keyboard.down('Shift');
      await page.mouse.wheel(0, 20_000);
      await page.keyboard.up('Shift');
    });
    await reaches('pan', async () => {
      for (let drag = 0; drag < 5 && !(await endsInView(wide)); drag++) {
        await page.mouse.move(room.x + room.width - 20, middle[1]);
        await page.mouse.down();
        await page.mouse.move(room.x + 20, middle[1], { steps: 10 });
        await page.mouse.up();
      }
    });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await waitFor(async () => (await viewOf()).scale < 1 && (await endsInView(wide)), 'fit shows everything', 10_000);
    await shot('fit');

    await pick('Startseite');
    await waitFor(async () => (await page.locator('et-part-board').count()) === 0, 'the board closed');
    await page.waitForTimeout(1500);
    assert.deepEqual(await savedZooms(), pageZooms, 'the saved zoom of the page');
    assert.deepEqual(await viewOf(), pageView, 'the view of the page');
    const hits = (pseudo) =>
      canvas().evaluate((selector) => document.querySelectorAll(`[et-button]${selector}`).length, pseudo);
    assert.deepEqual([await hits(':hover'), await hits(':focus-visible')], [0, 0], 'no state stays on the page');
    const onPage = canvas().locator(`[data-frame-box="page:desktop"] [data-part-id="${proposed}"]`).first();
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await waitFor(async () => (await onPage.boundingBox()).y > room.y, 'the button in view', 10_000);
    const at = await onPage.boundingBox();
    const hoversAt = async (x, y) => {
      await page.mouse.move(x, y);
      await page.waitForTimeout(200);

      return onPage.evaluate((button) => button.matches(':hover'));
    };
    await page.mouse.dblclick(at.x + at.width / 2, at.y + at.height / 2);
    await page.waitForTimeout(300);
    assert.equal(await hoversAt(at.x + at.width / 2, at.y + at.height / 2), true, 'the page takes the mouse');
    assert.equal(await hoversAt(at.x + at.width / 2, at.y + at.height + 60), false, 'and lets it go');
    await page.keyboard.press('Escape');

    await page.locator('[data-board-group="teile"]').click();
    await waitFor(
      async () => (await frameOf(`${proposed}:b:default`).locator('[data-ready]').count()) > 0,
      'the board again',
    );
    await waitFor(async () => (await viewOf()).scale === 1, 'the board opens at 100 % again', 10_000);
    await page.waitForTimeout(500);

    await page.mouse.move(...middle);
    await page.mouse.wheel(0, (await frameOf(`${proposed}:b:hover`).boundingBox()).y - middle[1]);
    await page.waitForTimeout(300);
    const pickedOn = async (state) => {
      const box = await frameOf(`${proposed}:b:${state}`).boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(200);

      return page.evaluate(() => {
        const { variant } = window.ng.getComponent(document.querySelector('et-studio-shell')).selection() ?? {};

        return variant && { id: variant.id, round: variant.round, targetId: variant.targetId };
      });
    };
    for (const state of STATES) {
      assert.deepEqual(await pickedOn(state), { id: 'b', round: 1, targetId: proposed }, `a click on ${state}`);
    }
    await shot('picked');
    const beforePick = await viewOf();
    await page.getByRole('button', { name: 'Übernehmen' }).click();
    await waitFor(
      async () => (await page.locator(`[data-live-cell^="${proposed}:"]`).count()) === 4,
      'the board without proposals',
    );
    await page.waitForTimeout(500);
    assert.deepEqual(await viewOf(), beforePick, 'the board stays where it was');
    assert.equal(await page.locator('[data-board-group="teile"]').count(), 1);

    await page.mouse.move(...middle);
    await page.mouse.wheel(0, -20_000);
    await page.waitForTimeout(300);
    await page.locator(`[data-board-part="${usage}"] [data-usage="${section}"]`).first().click();
    await waitFor(async () => {
      const target = canvas().locator(`[data-frame-box="page:desktop"] [studio-element-${section}]`);
      if (!(await target.count())) return false;
      const at = await target.boundingBox();
      const area = await page.locator('et-canvas').boundingBox();

      return at && at.y < area.y + area.height && at.y + at.height > area.y;
    }, 'the section in view');
    assert.equal(await page.locator('et-part-board').count(), 0);
    await shot('jump');
    assert.deepEqual(errors, []);
  });
}

const FAR_CASES = [
  {
    name: 'shop',
    files: {
      ...SHOP_PAGES,
      'elements/fuss/fuss.html': `${SHOP_PAGES['elements/fuss/fuss.html']}<div class="mobil">${part('tasche', 'Zur Tasche')}</div>`,
      'elements/fuss/fuss.css': `${SHOP_PAGES['elements/fuss/fuss.css']} .mobil { display: none; } @media (max-width: 600px) { .mobil { display: block; } }`,
      'pages/team/content.html': SHOP_PAGES['pages/team/content.html'].replace(
        '</section>',
        `${part('mitmachen', 'Mitrösten')}</section>`,
      ),
    },
    parts: {
      tasche: { name: 'Tasche', kind: 'button', appearance: { variant: 'filled' } },
      mitmachen: { name: 'Mitmachen', kind: 'button', appearance: { variant: 'outline' } },
    },
    texts: { tasche: 'Zur Tasche', mitmachen: 'Mitrösten' },
    phone: { part: 'tasche', around: '.mobil', display: 'block' },
    further: { part: 'mitmachen', section: 'leute', heading: 'Wir rösten' },
  },
  {
    name: 'club',
    files: {
      ...CLUB_PAGES,
      'elements/leiste/leiste.html': `${CLUB_PAGES['elements/leiste/leiste.html']}${part('tickets', 'Tickets')}`,
      'pages/team/content.html': CLUB_PAGES['pages/team/content.html'].replace(
        '</section>',
        `${part('probe', 'Probetraining')}</section>`,
      ),
    },
    parts: {
      tickets: { name: 'Tickets', kind: 'button', appearance: { variant: 'filled' } },
      probe: { name: 'Probe', kind: 'badge', appearance: {} },
    },
    texts: { tickets: 'Tickets', probe: 'Probetraining' },
    phone: { part: 'tickets', around: 'nav', display: 'flex' },
    further: { part: 'probe', section: 'kader', heading: 'Der Kader' },
  },
];

for (const { name, files, parts, texts, phone, further } of FAR_CASES) {
  test(
    `the parts board shows a phone-only part and a part of a further page (${name})`,
    { timeout: 280_000 },
    async (t) => {
      const { page, canvas, shot, errors } = await openProduct(t, {
        ...files,
        'parts.json': JSON.stringify({ parts, settledAt: {} }),
      });
      await page.locator('[data-board-group="teile"]').click();
      const frameOf = (id) => canvas().locator(`[data-frame-box^="board:${id}:current:default:"]`);
      for (const [id, text] of Object.entries(texts)) {
        const device = id === phone.part ? 'phone' : 'desktop';
        await waitFor(async () => {
          const frame = frameOf(id);
          if (!(await frame.locator('[data-ready]').count()) || !(await frame.innerText()).includes(text)) return false;
          const cell = await page.locator(`[data-live-cell="${id}:current:default"]`).boundingBox();
          const at = await frame.boundingBox();

          return (
            cell.width >= 40 && ['x', 'y', 'width', 'height'].every((side) => Math.abs(cell[side] - at[side]) <= 2.5)
          );
        }, `${id} stands on its cell with the text of the page`);
        assert.ok((await frameOf(id).getAttribute('data-frame-box')).endsWith(`:${device}`), `${id} on the ${device}`);
      }
      const shownAs = await frameOf(phone.part)
        .locator(`[data-part-id="${phone.part}"]`)
        .evaluate((element, around) => getComputedStyle(element.closest(around)).display, phone.around);
      assert.equal(shownAs, phone.display, 'the phone rules of the page apply to the cell');
      await page.waitForTimeout(500);
      await shot(`board-${name}-phone-and-further`);

      await page.locator(`[data-board-part="${further.part}"] [data-usage]`).click();
      await waitFor(async () => (await page.locator('et-part-board').count()) === 0, 'the board closed');
      await waitFor(
        () =>
          canvas().evaluate(
            (heading) => document.querySelector('[data-frame-box="page:desktop"]')?.innerText.includes(heading),
            further.heading,
          ),
        `the further page with ${further.section}`,
      );
      assert.deepEqual(errors, []);
    },
  );
}
