import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const part = (id, inner) => `<studio-part ref="${id}">${inner}</studio-part>`;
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
    usage: 'fragen',
    widest: 'fragen',
  },
];

for (const { name, files, parts, texts, proposed, section, usage = proposed, widest } of CASES) {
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
    const keys = [...Object.keys(texts).map((id) => `${id}:current`), `${proposed}:a`, `${proposed}:b`];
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
    const wide = frameOf(`${widest}:current`);
    assert.equal(await endsInView(wide), false, 'the wide part runs out to the right');
    await shot('open');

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
    await page.locator('[data-board-group="teile"]').click();
    await waitFor(async () => (await frameOf(`${proposed}:b`).locator('[data-ready]').count()) > 0, 'the board again');
    await waitFor(async () => (await viewOf()).scale === 1, 'the board opens at 100 % again', 10_000);
    await page.waitForTimeout(500);

    await page.mouse.move(...middle);
    await page.mouse.wheel(0, (await frameOf(`${proposed}:b`).boundingBox()).y - middle[1]);
    await page.waitForTimeout(300);
    const box = await frameOf(`${proposed}:b`).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.getByRole('button', { name: 'Übernehmen' }).click();
    await waitFor(
      async () => (await page.locator(`[data-live-cell^="${proposed}:"]`).count()) === 1,
      'the board without proposals',
    );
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
