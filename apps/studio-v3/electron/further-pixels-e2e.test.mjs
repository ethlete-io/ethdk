import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { BOTH, CLUB, openProduct, paintedOf, SHOP } from './fixtures/further-canvas.mjs';
import { differentPixels } from './fixtures/split-canvas.mjs';

const START_CSS =
  ' * { letter-spacing: 0.5px; } a { text-decoration: none; border-bottom: 3px solid rgb(200, 40, 40); } h2 { text-transform: uppercase; }';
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

const ROUNDS = [
  {
    css: '* { word-spacing: 6px; } a { color: rgb(0, 110, 60); font-weight: 700; } h2 { font-size: 34px; margin: 0 0 12px; border-left: 9px solid rgb(0, 110, 60); } header, footer, nav { opacity: 0.4; } section { padding: 40px 32px; } p.flex { flex-direction: column; gap: 20px; }',
    contents: {
      a: (title) =>
        `<main><section data-section="leute" data-name="Leute"><h2>${title}</h2><div class="grid" id="raster"><p>Ada</p><p>Jo</p></div><p class="flex"><i>Seit</i><i>2019</i></p><a>Alle zeigen</a></section></main>`,
      b: (title) =>
        `<section data-section="ueber" data-name="Über uns"><h2>${title}</h2><ul class="grid" id="raster"><li>Ada</li><li>Jo</li></ul><p class="flex"><i>Seit</i><i>2019</i></p></section>
<section data-section="kontakt" data-name="Kontakt"><h2>Schreib uns</h2><a>Zur Nachricht</a></section>`,
    },
    sections: { a: ['leute'], b: ['ueber', 'kontakt'] },
    pick: 'b',
  },
  {
    css: '* { word-spacing: 2px; } h2 { font-size: 26px; margin: 0; color: rgb(150, 40, 90); } section { padding: 24px 32px; background: rgb(235, 240, 255); } footer, nav { display: none; } p { margin: 0 0 18px; } section + section { border-top: 6px dotted rgb(150, 40, 90); }',
    contents: {
      a: (title) =>
        `<main><section data-section="ueber" data-name="Über uns"><h2>${title}</h2><div class="grid" id="raster"><p>Mia</p><p>Tom</p></div></section>
<section data-section="termine" data-name="Termine"><h2>Termine</h2><p class="flex"><b>Mai</b><a>Ansehen</a></p></section></main>`,
      b: (title) =>
        `<section data-section="kontakt" data-name="Kontakt"><h2>${title}</h2><p class="grid" id="raster"><i>Mia</i></p></section>`,
    },
    sections: { a: ['ueber', 'termine'], b: ['kontakt'] },
    pick: 'a',
  },
];

const roundFilesOf = (number, { css, contents }, title) =>
  Object.fromEntries(
    Object.entries(contents).flatMap(([id, htmlOf]) => {
      const path = `pages/team/layouts-round-${number}/${id}`;

      return [
        [`${path}.html`, htmlOf(title)],
        [`${path}.css`, css],
        [
          `${path}.json`,
          JSON.stringify({ name: `Fassung ${id}`, why: 'Weil.', recommended: id === 'a', page: { name: 'Team' } }),
        ],
      ];
    }),
  );

/** Writes every script the last pick kept again, so its change reaches the open window; returns how many there are. */
const writeKeptAgain = async (product) => {
  const paths = await readdir(join(product, 'pages/team'), { recursive: true });
  const kept = paths.filter((path) => path.startsWith('previous/') && path.endsWith('.ts'));
  for (const path of kept) {
    const file = join(product, 'pages/team', path);
    await writeFile(file, `${await readFile(file, 'utf8')}\n`);
  }

  return kept.length;
};

for (const { name, files, frame, texts } of CASES) {
  test(
    `a further page looks like the start page around it in its round, and like its round once picked, pixel for pixel (${name})`,
    { timeout: 600_000 },
    async (t) => {
      const ownStart = Object.fromEntries(Object.entries(files).filter(([path]) => !path.startsWith('pages/team/')));
      const app = await openProduct(t, withFrameTitle(ownStart), { exactPixels: true });
      await app.shows(texts.start);
      const paint = async (view, parts) => {
        const painted = {};
        for (const [id, devices] of Object.entries(parts))
          for (const device of devices) painted[`${id} ${device}`] = await paintedOf(view, { device, id });

        return painted;
      };
      const assertSame = (expected, painted, message) =>
        assert.deepEqual(
          Object.keys(expected)
            .map((key) => [key, differentPixels(expected[key], painted[key])])
            .filter(([, count]) => count),
          [],
          message,
        );
      const overview = async (shot) => {
        await app.page.evaluate(() => {
          const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
          canvas.scale.set(0.45);
          canvas.tx.set(40);
          canvas.ty.set(120);
        });
        await app.page.waitForTimeout(500);
        await app.shot(`${shot}-${name}`);
      };
      await app.page.evaluate(() => (window.isFirstLoad = true));
      const onStart = await paint(app, frame);
      for (const [at, round] of ROUNDS.entries()) {
        const number = at + 1;
        for (const [path, text] of Object.entries(roundFilesOf(number, round, texts.team))) {
          await mkdir(dirname(join(app.product, path)), { recursive: true });
          await writeFile(join(app.product, path), text);
        }
        if (number === 1) await pageRowIn(app.page, 'Team').click({ timeout: 60_000 });
        const contentIn = {};
        for (const id of Object.keys(round.contents)) {
          const frameOf = (device) => app.canvas().locator(`[data-frame-box="r${number}:${id}:${device}"]`);
          for (const device of BOTH) await frameOf(device).locator('[data-ready]').waitFor({ timeout: 90_000 });
          for (const device of BOTH)
            assert.equal(
              await frameOf(device)
                .locator('#raster')
                .evaluate((element) => getComputedStyle(element).display),
              'grid',
              `the utility of variant ${id} on ${device}`,
            );
          assertSame(onStart, await paint({ ...app, frameOf }, frame), `the frame of variant ${id} in round ${number}`);
          const sections = Object.fromEntries(round.sections[id].map((section) => [section, BOTH]));
          contentIn[id] = { sections, painted: await paint({ ...app, frameOf }, sections) };
        }
        await overview(`round-${number}`);
        await app.page.locator(`[data-chip="r${number}:${round.pick}:desktop"] [role="button"]`).click();
        await app.page.getByRole('button', { name: 'Übernehmen' }).click();
        const picked = contentIn[round.pick];
        await app
          .canvas()
          .locator(`[data-frame-box^="r${number}:"]`)
          .first()
          .waitFor({ state: 'detached', timeout: 60_000 });
        for (const device of BOTH)
          for (const id of Object.keys(picked.sections))
            await app.frameOf(device).locator(`[studio-element-${id}]`).waitFor({ timeout: 60_000 });
        const keptScripts = await writeKeptAgain(app.product);
        if (number > 1) assert.ok(keptScripts, 'the pick keeps the scripts of the page before it');
        await overview(`picked-${number}`);
        assertSame(onStart, await paint(app, frame), `the frame of the page picked in round ${number}`);
        assertSame(picked.painted, await paint(app, picked.sections), `the page picked in round ${number}`);
        assert.ok(await app.page.evaluate(() => window.isFirstLoad), `the window loaded again after pick ${number}`);
      }
    },
  );
}
