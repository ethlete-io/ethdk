import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { BOTH, CLUB, openProduct, paintedOf, SHOP } from './fixtures/further-canvas.mjs';
import { differentPixels } from './fixtures/split-canvas.mjs';

const ROUND = 'pages/team/layouts-round-1';
const START_CSS =
  ' * { letter-spacing: 0.5px; } a { text-decoration: none; border-bottom: 3px solid rgb(200, 40, 40); } h2 { text-transform: uppercase; }';
const VARIANT_CSS =
  '* { word-spacing: 6px; } a { color: rgb(0, 110, 60); font-weight: 700; } h2 { font-size: 34px; margin: 0 0 12px; border-left: 9px solid rgb(0, 110, 60); } header, footer, nav { opacity: 0.4; } section { padding: 40px 32px; } p.flex { flex-direction: column; gap: 20px; }';

const withFrameTitle = (files) => ({
  ...files,
  'pages/start/page.html': `${files['pages/start/page.html']}\n<div id="hinweis" class="hinweis grid"><h2>Hinweis</h2><p class="flex"><b>Neu</b><a>Mehr dazu</a></p></div>`,
  'pages/start/page.css': `${files['pages/start/page.css']}${START_CSS} .hinweis.grid { display: flex; align-items: center; gap: 24px; padding: 24px 32px; }`,
});

const CASES = [
  {
    name: 'shop',
    files: SHOP,
    frame: { kopf: BOTH, fuss: BOTH, hinweis: BOTH },
    texts: { start: 'Frisch geröstet', team: 'Wer röstet' },
  },
  {
    name: 'club',
    files: CLUB,
    frame: { kopf: BOTH, fuss: BOTH, hinweis: BOTH, leiste: ['phone'] },
    texts: { start: 'Gegen Nord', team: 'Wer spielt' },
  },
];

const CONTENTS = {
  a: (title) =>
    `<main><section data-section="leute" data-name="Leute"><h2>${title}</h2><div class="grid" id="raster"><p>Ada</p><p>Jo</p></div><p class="flex"><i>Seit</i><i>2019</i></p><a>Alle zeigen</a></section></main>`,
  b: (title) =>
    `<section data-section="ueber" data-name="Über uns"><h2>${title}</h2><ul class="grid" id="raster"><li>Ada</li><li>Jo</li></ul></section>
<section data-section="kontakt" data-name="Kontakt"><h2>Schreib uns</h2><a>Zur Nachricht</a></section>`,
};

const roundOf = (title) =>
  Object.fromEntries(
    Object.entries(CONTENTS).flatMap(([id, htmlOf]) => [
      [`${ROUND}/${id}.html`, htmlOf(title)],
      [`${ROUND}/${id}.css`, VARIANT_CSS],
      [
        `${ROUND}/${id}.json`,
        JSON.stringify({ name: `Fassung ${id}`, why: 'Weil.', recommended: id === 'a', page: { name: 'Team' } }),
      ],
    ]),
  );

for (const { name, files, frame, texts } of CASES) {
  test(
    `the round of a further page shows the frame of the start page pixel for pixel, its content takes nothing from the start page css (${name})`,
    { timeout: 420_000 },
    async (t) => {
      const ownStart = Object.fromEntries(Object.entries(files).filter(([path]) => !path.startsWith('pages/team/')));
      const app = await openProduct(t, withFrameTitle(ownStart));
      await app.shows(texts.start);
      const paint = async (view) => {
        const painted = {};
        for (const [id, devices] of Object.entries(frame))
          for (const device of devices) painted[`${id} ${device}`] = await paintedOf(view, { device, id });

        return painted;
      };
      const onStart = await paint(app);
      for (const [path, text] of Object.entries(roundOf(texts.team))) {
        await mkdir(dirname(join(app.product, path)), { recursive: true });
        await writeFile(join(app.product, path), text);
      }
      await app.page
        .locator('.et-tree-node-label')
        .filter({ has: app.page.locator('[title="Team"]') })
        .first()
        .click({ timeout: 60_000 });
      for (const id of Object.keys(CONTENTS)) {
        const frameOf = (device) => app.canvas().locator(`[data-frame-box="r1:${id}:${device}"]`);
        for (const device of BOTH) await frameOf(device).locator('[data-ready]').waitFor({ timeout: 90_000 });
        for (const device of BOTH)
          assert.equal(
            await frameOf(device)
              .locator('#raster')
              .evaluate((element) => getComputedStyle(element).display),
            'grid',
            `the utility of variant ${id} on ${device}`,
          );
        const inRound = await paint({ ...app, frameOf });
        const different = Object.keys(onStart).map((key) => [key, differentPixels(onStart[key], inRound[key])]);
        assert.deepEqual(
          different.filter(([, count]) => count),
          [],
          `variant ${id}`,
        );
      }
      await app.page.evaluate(() => {
        const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
        canvas.scale.set(0.45);
        canvas.tx.set(40);
        canvas.ty.set(120);
      });
      await app.page.waitForTimeout(500);
      await app.shot(`round-${name}`);
    },
  );
}
