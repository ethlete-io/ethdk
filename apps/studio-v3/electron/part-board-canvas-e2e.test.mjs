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
  },
];

for (const { name, files, parts, texts, proposed, section, usage = proposed } of CASES) {
  test(`the parts board shows each part as the page draws it (${name})`, { timeout: 280_000 }, async (t) => {
    const { page, product, canvas, errors } = await openProduct(t, {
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
        if (['x', 'y', 'width', 'height'].some((side) => Math.abs(cell[side] - frame[side]) > 1.5)) return false;
      }

      return true;
    }, 'every frame lies on its cell');
    const { scale, tx } = await viewOf();
    assert.ok(scale <= 1 && tx === 0);
    const room = await page.locator('et-canvas').boundingBox();
    for (const key of keys) {
      const cell = await frameOf(key).boundingBox();
      assert.ok(cell.x + cell.width < room.x + room.width, `${key} ends inside the view`);
    }
    await shot('open');

    const box = await frameOf(`${proposed}:b`).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.getByRole('button', { name: 'Übernehmen' }).click();
    await waitFor(
      async () => (await page.locator(`[data-live-cell^="${proposed}:"]`).count()) === 1,
      'the board without proposals',
    );
    assert.equal(await page.locator('[data-board-group="teile"]').count(), 1);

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
