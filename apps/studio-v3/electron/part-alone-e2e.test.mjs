import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { PART_RIM, partFrameOf } from '../src/app/canvas-layout.ts';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const part = (id, inner) => `<studio-part ref="${id}">${inner}</studio-part>`;
const withHtml = (files, added) => ({
  ...files,
  ...Object.fromEntries(Object.entries(added).map(([file, html]) => [file, files[file] + html])),
});
const PANELS = '<div aria-label="Eins">Erster Text</div><div aria-label="Zwei">Zweiter Text</div>';
const PHOTO = encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9" fill="rgb(20,90,60)"/></svg>',
);

const PRODUCTS = [
  {
    name: 'shop',
    files: withHtml(SHOP, {
      'elements/filter/filter.html': `Nur heute ${part('filtern', 'Filtern')} bis zwölf`,
      'components/sorte/sorte.html': part('bio', 'Bio'),
      'elements/regal/regal.html': `<div style="position: relative; padding: 60px"><img alt="" src="data:image/svg+xml,${PHOTO}" style="position: absolute; inset: 0; width: 100%; height: 100%"><span style="position: relative">${part('neu', 'Neu')}</span><b style="position: absolute; left: 60px; top: 48px">Bild</b></div>`,
      'elements/fuss/fuss.html': part('karte', '<p>Laden in Kiel</p>') + part('reiter', PANELS),
    }),
    parts: {
      filtern: { name: 'Filtern', kind: 'button', appearance: { variant: 'filled' } },
      bio: { name: 'Bio', kind: 'badge', appearance: {} },
      neu: { name: 'Neu', kind: 'badge', appearance: {} },
      karte: { name: 'Karte', kind: 'card', appearance: { variant: 'filled' } },
      reiter: { name: 'Reiter', kind: 'tabs', appearance: {} },
      weg: { name: 'Weg', kind: 'button', appearance: {} },
    },
    grounds: {
      filtern: [226, 206, 170],
      bio: [250, 244, 232],
      neu: [20, 90, 60],
      karte: [60, 48, 38],
      reiter: [60, 48, 38],
    },
    phoneOnly: [],
    proposal: { id: 'filtern', appearance: { variant: 'outline', size: 'xl' } },
    edited: { file: 'elements/filter/filter.html', from: 'Filtern', to: 'Auswahl', id: 'filtern' },
  },
  {
    name: 'club',
    files: withHtml(CLUB, {
      'elements/verein/verein.html': `${part('fragen', PANELS)}<div style="height: 0; overflow: hidden">${part('weg', 'Zu')}</div>`,
      'elements/spieltag/spieltag.html': `<p>Karten ${part('karten', 'Karten kaufen')} am Tor</p>`,
      'elements/leiste/leiste.html': part('mehr', 'Mehr'),
    }),
    parts: {
      fragen: { name: 'Fragen', kind: 'accordion', appearance: {} },
      karten: { name: 'Karten', kind: 'button', appearance: { variant: 'outline' } },
      mehr: { name: 'Mehr', kind: 'button', appearance: { variant: 'filled' } },
      weg: { name: 'Weg', kind: 'button', appearance: {} },
    },
    grounds: { fragen: [240, 243, 250], karten: [255, 255, 255], mehr: [20, 40, 90] },
    phoneOnly: ['mehr'],
    proposal: { id: 'karten', appearance: { variant: 'filled', size: 'xl' } },
    edited: { file: 'elements/spieltag/spieltag.html', from: 'Karten kaufen', to: 'Zum Verkauf', id: 'karten' },
  },
];

for (const { name, files, parts, grounds, phoneOnly, proposal, edited } of PRODUCTS) {
  test(
    `a part alone stands in a frame of its own size on its own ground (${name})`,
    { timeout: 280_000 },
    async (t) => {
      const { page, product, canvas, errors } = await openProduct(t, {
        ...files,
        'parts.json': JSON.stringify({ parts, settledAt: {} }),
      });
      await waitFor(
        () => canvas().evaluate(() => !!document.querySelector('[data-frame-id="page:desktop"][data-ready]')),
        'the page',
      );
      const base = await canvas().evaluate(() => {
        const frames = window.ng.getComponent(document.querySelector('et-canvas-frames'));
        const { setContent } = frames.bridge;
        window.__sizes = {};
        window.__draw = (drawn) => setContent({ ...frames.content(), frames: drawn });
        frames.bridge.setContent = () => undefined;
        frames.bridge.setView = () => undefined;
        frames.bridge.onMeasure(({ partSizes }) => Object.assign(window.__sizes, partSizes));
        document.querySelector('[data-canvas-hit-surface]').previousElementSibling.style.transform = 'none';

        return { ...frames.content().frames[0], parts: frames.content().parts };
      });
      // Studio's own labels lie over the frames.
      await page.addStyleTag({
        content: 'et-canvas * { visibility: hidden !important; } et-canvas iframe { visibility: visible !important; }',
      });
      const cells = [
        ...Object.keys(parts).map((id) => ({ id: `teil:${id}`, partId: id })),
        {
          id: 'vorschlag',
          partId: proposal.id,
          parts: base.parts.map((item) =>
            item.id === proposal.id ? { ...item, appearance: proposal.appearance } : item,
          ),
        },
      ];
      let partSizes = {};
      let frames = [];
      const draw = async () => {
        let y = 20;
        frames = cells.flatMap((cell) => {
          const frame = partFrameOf({ option: { ...base, parts: cell.parts }, ...cell, x: 20, y, partSizes });
          y += (frame?.h ?? 0) + 20;

          return frame ? [frame] : [];
        });
        await canvas().evaluate((drawn) => window.__draw(drawn), frames);
      };
      await waitFor(
        async () => {
          await draw();
          const next = await canvas().evaluate(() => window.__sizes);
          const settled = JSON.stringify(next) === JSON.stringify(partSizes) && frames.every((frame) => frame.w > 0);
          partSizes = { ...next };
          await page.waitForTimeout(300);

          return settled;
        },
        'every part measured',
        20_000,
      ).catch((error) => assert.fail(`${error.message} ${JSON.stringify(partSizes)}`));
      if (shotDir) {
        await mkdir(shotDir, { recursive: true });
        await page.screenshot({ path: join(shotDir, `${name}.png`) });
      }

      assert.ok(!frames.some((frame) => frame.id.startsWith('teil:weg')), 'a part no device shows has no frame');
      for (const [id, ground] of Object.entries(grounds)) {
        const device = phoneOnly.includes(id) ? 'phone' : 'desktop';
        const box = canvas().locator(`[data-frame-box="teil:${id}:${device}"]`);
        const seen = await box.evaluate((frame, id) => {
          const own = frame.querySelector('form').getBoundingClientRect();
          const target = [...frame.querySelectorAll(`[data-part-id="${id}"]`)].find((e) => e.getClientRects().length);
          const { left, top, right, bottom } = target.getBoundingClientRect();

          return [left - own.left, top - own.top, own.right - right, own.bottom - bottom];
        }, id);
        for (const rim of seen) assert.ok(Math.abs(rim - PART_RIM) <= 1, `${id}: even rim, got ${seen}`);
        const { x, y, width, height } = await box.locator('form').boundingBox();
        // A part as wide as the page runs under the side panel.
        const clip = { x, y, height, width: Math.min(width, 700) };
        const image = PNG.sync.read(await page.screenshot({ clip }));
        const at = 5;
        const right = image.width - 12;
        const isGround = (x, y) => {
          const offset = (y * image.width + x) * 4;

          return ground.every((value, index) => Math.abs(value - image.data[offset + index]) <= 12);
        };
        const stray = [];
        for (let x = 12; x < right; x += 1) {
          for (const y of [at, image.height - 1 - at]) if (!isGround(x, y)) stray.push([x, y]);
        }
        const middle = Array.from({ length: right - 12 }, (_, x) => x + 12);
        const rows = Array.from({ length: image.height - 2 * PART_RIM }, (_, y) => y + PART_RIM);
        assert.ok(
          rows.some((y) => middle.some((x) => !isGround(x, y))),
          `${id}: the part itself shows`,
        );
        assert.deepEqual(stray.slice(0, 3), [], `${id}: only its ground in the rim (${stray.length} px)`);
      }

      const [own, proposed] = [`teil:${proposal.id}:desktop`, 'vorschlag:desktop'].map((id) => partSizes[id]);
      assert.ok(proposed.height > own.height, `a proposal has its own size: ${JSON.stringify([own, proposed])}`);

      const file = join(product, edited.file);
      await writeFile(file, files[edited.file].replace(edited.from, edited.to));
      const waited = await canvas().evaluate(
        ({ id, text }) =>
          new Promise((resolve) => {
            const frame = () => document.querySelector(`[data-frame-box="teil:${id}:desktop"]`);
            const other = () => document.querySelector('[data-frame-box="teil:' + id + ':desktop"] [data-ready]');
            const began = performance.now();
            const look = () =>
              (frame()?.textContent.includes(text) && other()) || performance.now() - began > 20_000
                ? resolve(performance.now() - began)
                : requestAnimationFrame(look);
            look();
          }),
        { id: edited.id, text: edited.to },
      );
      console.log(`${name}: remount after an edit ${Math.round(waited)} ms`);
      assert.ok(waited < 1_900, `a remount does not wait for a rename: ${waited} ms`);
      assert.deepEqual(errors, []);
    },
  );
}
