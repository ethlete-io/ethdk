import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { storePictures } from './chat-pictures.mjs';
import { launchCanvasApp, startPageTreeOf, studioDirOf, waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf, CASES, productOf } from './fixtures/further-studio.mjs';
import { fakeAgentOf } from './fixtures/placeholder-rounds.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const DRAW = 'Zeichne die Startseite mit meinen Bildern.';
const CHANGE = 'Zeig mir den ersten Bereich in zwei Fassungen.';
const ROUND = 'pages/start/layouts-round-1';
const CSS =
  'img, studio-media { display: block; width: 240px; height: 160px; object-fit: cover; } section { padding: 24px; } .karten { display: flex; gap: 16px; } .grund { height: 200px; background: url("assets/images/grund.png") center / cover; }';

const media = (id) =>
  `<studio-media kind="image" asset="${id}" purpose="Bild" aspect="3:2" label="${id}"></studio-media>`;
const rows = (list, set) => ({
  sets: { [set]: { name: 'Liste', fields: { titel: 'Titel', bild: 'Bild' }, images: ['bild'], rows: list } },
});

/** Every way a page names a picture: a path, an id, a bound path, a css ground, a row, a component, and one only a state shows. */
const PRODUCTS = {
  tischlerei: {
    ids: ['werkstatt', 'tisch', 'regal', 'grund', 'bank', 'detail'],
    first: 'auftakt',
    html: `<section data-section="auftakt" data-name="Auftakt"><h1>Möbel nach Maß</h1><img src="assets/images/werkstatt.png" alt="Werkstatt"></section>
<section data-section="stuecke" data-name="Stücke"><h2>Stücke</h2><div class="karten">@for (one of stuecke(); track one.titel) {<article><studio-media kind="image" [asset]="one.bild" [label]="one.titel" purpose="Stück" aspect="3:2"></studio-media><p>{{ one.titel }}</p></article>}</div></section>
<section data-section="raum" data-name="Raum"><h2>Raum</h2><div class="grund"></div><img [src]="'assets/images/bank.png' | assetUrl" alt="Bank">@if (offen()) {<aside>${media('detail')}</aside>}</section>`,
    data: rows(
      [
        { titel: 'Tisch', bild: 'tisch' },
        { titel: 'Regal', bild: 'regal' },
      ],
      'stuecke',
    ),
  },
  lagerleitstand: {
    ids: ['halle', 'tor', 'rampe', 'grund', 'stapler', 'schaden'],
    first: 'lage',
    html: `<section data-section="lage" data-name="Lage"><h1>Lage heute</h1>${media('halle')}</section>
<section data-section="orte" data-name="Orte"><h2>Orte</h2><div class="karten"><article class="ort" data-component="Ort">${media('tor')}<p>Tor</p></article><article class="ort" data-component="Ort">${media('rampe')}<p>Rampe</p></article></div></section>
<section data-section="geraete" data-name="Geräte"><h2>Geräte</h2><div class="grund"></div><img src="assets/images/stapler.png" alt="Stapler">@if (offen()) {<img src="assets/images/schaden.png" alt="Schaden">}</section>`,
  },
};

const pictureOf = (at) => {
  const png = new PNG({ width: 60, height: 40 });
  for (let pixel = 0; pixel < png.data.length; pixel += 4)
    png.data.set([(at * 40 + pixel / 80) % 256, (at * 90) % 256, 150, 255], pixel);

  return PNG.sync.write(png);
};

const turnsOf = ({ html, data, first, ids }) => {
  const source = 'export class Seite { public offen = input(false); }';
  const of = (key, page) => ({
    ...alternativeOf(ROUND, key, { html: page, css: CSS, source }),
    [`${ROUND}/${key}.drawings.html`]: '<page data-drawing="Offen" [offen]="true"></page>',
    ...(data ? { [`${ROUND}/data/${key}.json`]: JSON.stringify(data) } : {}),
  });
  const section = (text) => `<h1>${text}</h1><img src="assets/images/${ids[0]}.png" alt="Neu">`;
  const dir = `pages/start/${first}-round-1`;

  return [
    { when: DRAW, say: 'Gezeichnet.', files: { ...of('a', html), ...of('b', html.replace('</h1>', ' b</h1>')) } },
    {
      when: CHANGE,
      say: 'Zwei Fassungen.',
      files: {
        ...alternativeOf(dir, 'a', { html: section('Ruhig'), css: 'img { width: 300px; }' }),
        ...alternativeOf(dir, 'b', { html: section('Laut'), css: 'img { width: 400px; }' }),
      },
    },
  ];
};

/** What each frame of the canvas shows of its pictures: the names drawn, and what is not drawn. */
const seenIn = (canvas) =>
  canvas.locator('[data-frame-box]').evaluateAll(async (frames) => {
    const nameOf = (url) => decodeURIComponent(url).match(/images\/([a-z0-9-]+)\.png/u)?.[1];
    const loads = (src) =>
      new Promise((done) => {
        const image = new Image();
        image.onload = () => done(image.naturalWidth > 0);
        image.onerror = () => done(false);
        image.src = src;
      });
    const all = [];
    for (const frame of frames) {
      const drawn = [];
      const lost = [];
      for (const element of frame.querySelectorAll('*')) {
        if (element.localName === 'studio-media' && !element.querySelector('img'))
          lost.push(element.outerHTML.slice(0, 160));
        if (element.localName === 'img') {
          const id = element.dataset.image ?? nameOf(element.currentSrc);
          const isDrawn = element.complete && element.naturalWidth === 60 && element.offsetWidth > 0;
          (isDrawn ? drawn : lost).push(id ?? element.outerHTML.slice(0, 160));
        }
        const ground = getComputedStyle(element).backgroundImage.match(/url\("([^"]*images[^"]*)"\)/u)?.[1];
        if (ground) ((await loads(ground)) ? drawn : lost).push(nameOf(ground) ?? ground.slice(0, 160));
      }
      all.push({
        id: frame.dataset.frameBox,
        isReady: !!frame.querySelector('[data-ready]'),
        drawn: drawn.sort(),
        lost,
      });
    }

    return all;
  });

for (const [id, product] of Object.entries(PRODUCTS))
  test(
    `${id}: a picked and split page draws every own picture in every state after Studio was quit and after it was killed`,
    { timeout: 600_000 },
    async (t) => {
      const dir = await studioDirOf(t, 'studio-pictures-reopen-');
      const { project, product: folder } = await productOf(
        dir,
        CASES.find((one) => one.id === id),
      );
      await rm(join(folder, 'pages/start'), { recursive: true });
      await rm(join(folder, 'assets/images'), { recursive: true, force: true });
      const given = join(dir, 'given');
      await mkdir(given);
      const files = await Promise.all(
        product.ids.map(async (name, at) => {
          const path = join(given, `${name}.png`);
          await writeFile(path, pictureOf(at + 1));

          return { path, name: `${name}.png` };
        }),
      );
      assert.equal((await storePictures(folder, files)).pictures.length, files.length);
      const script = join(dir, 'script.json');
      await writeFile(script, JSON.stringify(turnsOf(product)));
      await fakeAgentOf(t, { dir, project, script });

      let running;
      const canvas = () => running.page.frames().find((frame) => frame.url().includes('canvas.html'));
      const start = async () => {
        running = await launchCanvasApp(t, { dir, project });
        const { page } = running;
        await page.locator('et-select').first().click({ timeout: 90_000 });
        await page
          .locator('et-select-option')
          .filter({ hasText: /Produkt A/u })
          .first()
          .click();
      };
      const reopen = async () => {
        await start();
        await startPageTreeOf(running.page);
      };
      const button = (name) => running.page.getByRole('button', { name, exact: true });
      const say = async (text) => {
        await running.page.locator('textarea').last().fill(text);
        await button('Senden').click();
      };
      const take = async (prefix) => {
        await button('Einpassen').click();
        await running.page.waitForTimeout(1_000);
        await running.page
          .locator(`[data-chip="${prefix}:desktop"] [role="button"]:not([aria-disabled])`)
          .click({ timeout: 60_000 });
        await button('Übernehmen').click();
      };
      const base = product.ids.slice(0, -1).sort();
      const all = [...product.ids].sort();
      const pagePictures = async (what) => {
        let seen = [];
        await waitFor(
          async () => {
            seen = (await seenIn(canvas())).filter(({ id: frame }) => !frame.includes('r1:'));

            return (
              seen.length >= 4 &&
              seen.every(({ isReady, drawn, lost }) => isReady && !lost.length && drawn.length >= base.length)
            );
          },
          what,
          60_000,
        ).catch((error) => assert.fail(`${error.message}\n${JSON.stringify(seen, null, 1)}`));
        if (shotDir) {
          await button('Einpassen').click();
          await running.page.waitForTimeout(1_000);
          await running.page.screenshot({ path: join(shotDir, `${id}-${what.replaceAll(' ', '-')}.png`) });
        }
        const shown = Object.fromEntries(seen.map(({ id: frame, drawn }) => [frame, drawn]));
        t.diagnostic(`${what}: ${JSON.stringify(shown)}`);
        for (const [frame, drawn] of Object.entries(shown))
          assert.deepEqual(drawn, frame.startsWith('page:') ? base : all, `${what}: ${frame}`);
      };

      await start();
      await say(DRAW);
      await take('r1:b');
      await waitFor(() => existsSync(join(folder, `elements/${product.first}`)), 'the split page', 120_000);
      await pagePictures('drawn picked and split');

      await running.stop();
      await reopen();
      await pagePictures('after a quit');

      process.kill(-running.app.pid, 'SIGKILL');
      await running.stop();
      await reopen();
      await pagePictures('after a kill');

      await say(CHANGE);
      await waitFor(
        async () =>
          (await seenIn(canvas())).some(
            ({ id: frame, isReady }) => frame.startsWith(`section:${product.first}:r1:b`) && isReady,
          ),
        'the section round',
        60_000,
      ).catch(async (error) => assert.fail(`${error.message}\n${JSON.stringify(await seenIn(canvas()))}`));
      await pagePictures('beside the section round');
      await take(`section:${product.first}:r1:b`);
      await waitFor(
        async () => (await canvas().locator('[data-frame-box="page:desktop"]').innerText()).includes('Laut'),
        'the picked section',
        60_000,
      );
      await pagePictures('after the section pick');
    },
  );
