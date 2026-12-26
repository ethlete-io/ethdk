import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { chromium } from 'playwright';
import { adoptOption } from './adopt.mjs';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { readFirstInFrame } from './fixtures/read-in-frame.mjs';

const source = fileURLToPath(new URL('./fixtures/video-logo-project', import.meta.url));
const splitPage = fileURLToPath(new URL('./fixtures/row-images-split', import.meta.url));
const shot = process.env['STUDIO_V3_ROW_IMAGES_SHOT'];
const seeded = process.env['STUDIO_V3_ROW_IMAGES_SEEDED'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const PRODUCT = 'product-a';

const HIGHLIGHTS = {
  name: 'Titelbild',
  fields: { titel: 'Titel', text: 'Kurzbeschreibung' },
  rows: [
    { titel: 'Nordlicht über Tromsø', text: 'Eine Fotografin reist in den Polarwinter.' },
    { titel: 'Die Werft', text: 'In einer Hamburger Werft verschwindet ein Schiff.' },
  ],
};
const NEW_TITLES = {
  name: 'Neu hinzugefügt',
  fields: { titel: 'Titel', art: 'Art', jahr: 'Jahr' },
  rows: [
    { titel: 'Kleine Riesen', art: 'Film', jahr: '2022' },
    { titel: 'Sturmflut 1962', art: 'Film', jahr: '2021' },
    { titel: 'Das Archiv', art: 'Serie', jahr: '2024' },
    { titel: 'Funkstille', art: 'Film', jahr: '2020' },
    { titel: 'Weinberg', art: 'Serie', jahr: '2023' },
    { titel: 'Der letzte Zug nach Görlitz', art: 'Film', jahr: '2019' },
  ],
};

const slugOf = (title) =>
  title
    .toLowerCase()
    .replaceAll('ø', 'o')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');

const chunkOf = (type, data) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));

  return Buffer.concat([length, body, crc]);
};

const solidPngOf = (width, height, [r, g, b]) => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const line = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [r, g, b]).flat())]);
  const pixels = Buffer.concat(Array.from({ length: height }, () => line));

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunkOf('IHDR', header),
    chunkOf('IDAT', deflateSync(pixels)),
    chunkOf('IEND', Buffer.alloc(0)),
  ]);
};

const withImageFields = (set, fields) => ({
  ...set,
  fields: { ...set.fields, ...Object.fromEntries(fields.map((field) => [field, field])) },
  images: fields,
  rows: set.rows.map((row) => ({
    ...row,
    ...Object.fromEntries(fields.map((field) => [field, `${field}-${slugOf(row.titel)}`])),
  })),
});

const placeImages = async (folder) => {
  const data = {
    highlights: withImageFields(HIGHLIGHTS, ['cover', 'titelart']),
    'neu-hinzugefuegt': withImageFields(NEW_TITLES, ['poster']),
  };
  const record = {};
  await mkdir(join(folder, 'assets', 'images'), { recursive: true });
  let hue = 0;
  for (const [id, set] of Object.entries(data)) {
    await writeFile(join(folder, 'data', `${id}.json`), `${JSON.stringify(set, null, 2)}\n`);
    for (const row of set.rows) {
      for (const field of set.images) {
        const asset = row[field];
        const [width, height] = { poster: [20, 30], cover: [32, 18], titelart: [60, 12] }[field];
        hue += 37;
        await writeFile(
          join(folder, 'assets', 'images', `${asset}.png`),
          solidPngOf(width, height, [hue % 256, (hue * 3) % 256, 200]),
        );
        record[asset] = { file: `images/${asset}.png` };
      }
    }
  }
  await writeFile(join(folder, 'assets', 'images.json'), `${JSON.stringify({ images: record }, null, 2)}\n`);
};

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const openStudio = async (t, dir, project) => {
  const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
    env: {
      ...process.env,
      XDG_CONFIG_HOME: join(dir, 'config'),
      CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
      CODEX_HOME: join(dir, 'codex-config'),
      STUDIO_V3_PROJECT: project,
      STUDIO_V3_PORT: String(port),
    },
    stdio: 'ignore',
    detached: true,
  });
  t.after(async () => {
    await stopApp(app);
    await rm(dir, { recursive: true, force: true });
  });
  const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
  t.after(() => browser.close().catch(() => undefined));
  const page = await waitFor(
    async () =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((candidate) => candidate.url().startsWith('http')),
    'Studio window',
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: new RegExp(PRODUCT.replace('-', '.?'), 'i') })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });

  return page;
};

test('a loop with a row image renders each row with its own picture', { timeout: 240_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-row-images-'));
  const project = join(dir, 'project');
  await cp(source, project, { recursive: true });
  const folder = join(project, '.ethlete/design', PRODUCT);
  await cp(splitPage, folder, { recursive: true });
  await mkdir(join(folder, 'data'), { recursive: true });
  if (seeded) {
    for (const set of ['highlights', 'neu-hinzugefuegt'])
      await cp(join(seeded, 'data', `${set}.json`), join(folder, 'data', `${set}.json`));
    await cp(join(seeded, 'assets', 'images'), join(folder, 'assets', 'images'), { recursive: true });
    await cp(join(seeded, 'assets', 'images.json'), join(folder, 'assets', 'images.json'));
  } else {
    await placeImages(folder);
  }
  const page = await openStudio(t, dir, project);
  const root = await waitFor(async () => {
    const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

    return frame && (await frame.locator('[data-frame-id="page:desktop"] [data-section="neu"]').count()) ? frame : null;
  }, 'page frames');
  const sectionOf = (device, id) => root.locator(`[data-frame-box="page:${device}"] [data-section="${id}"]`);

  const newRows = JSON.parse(readFileSync(join(folder, 'data', 'neu-hinzugefuegt.json'), 'utf8')).rows;
  const posters = sectionOf('desktop', 'neu').locator('img[data-image]');
  await waitFor(async () => (await posters.count()) === newRows.length, 'one poster per row');
  const shown = await waitFor(async () => {
    const all = await posters.evaluateAll((elements) =>
      elements.map((element) => ({
        id: element.getAttribute('data-image'),
        state: element.getAttribute('data-image-state'),
        src: element.currentSrc,
      })),
    );

    return all.every((poster) => poster.state === 'real' && poster.src) ? all : null;
  }, 'real posters');
  assert.deepEqual(
    shown.map((poster) => poster.id),
    newRows.map((row) => row.poster),
  );
  assert.equal(new Set(shown.map((poster) => poster.src)).size, newRows.length, 'every row its own picture');

  const box = await posters.first().boundingBox();
  assert.ok(Math.abs(box.width / box.height - 2 / 3) < 0.03, `poster is 2:3 (${box.width}x${box.height})`);
  const fit = await posters.first().evaluate((img) => getComputedStyle(img).objectFit);
  assert.equal(fit, 'cover');

  const art = sectionOf('desktop', 'hero').locator('img[data-image^="titelart-"]').first();
  await waitFor(async () => (await art.getAttribute('data-image-state')) === 'real', 'real title art');
  const artShown = await readFirstInFrame(
    root,
    '[data-frame-box="page:desktop"] [data-section="hero"] img[data-image^="titelart-"]',
    (img) => {
      const box = img.getBoundingClientRect();
      const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);

      return {
        fit: getComputedStyle(img).objectFit,
        drawn: [img.naturalWidth * scale, img.naturalHeight * scale],
        box: [box.width, box.height],
      };
    },
  );
  assert.equal(artShown.fit, 'contain', 'title art is never cropped');
  assert.ok(
    artShown.drawn[0] <= artShown.box[0] + 0.5 && artShown.drawn[1] <= artShown.box[1] + 0.5,
    `the whole title art fits its box (${artShown.drawn} in ${artShown.box})`,
  );

  if (shot) {
    await page.setViewportSize({ width: 1440, height: 2600 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 2600,
      deviceScaleFactor: 2,
      mobile: false,
    });
    for (const [device, id, name] of [
      ['desktop', 'hero', 'b1953-hero-desktop.png'],
      ['desktop', 'neu', 'b1953-neu-desktop.png'],
      ['phone', 'hero', 'b1953-hero-phone.png'],
      ['phone', 'neu', 'b1953-neu-phone.png'],
    ]) {
      const target = sectionOf(device, id);
      await target.evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'center' }));
      await page.waitForTimeout(1500);
      await target.screenshot({ path: join(shot, name) });
    }
  }
});

test(
  'an Angular free variant resolves each row image and repaints a swapped file in place',
  { timeout: 150_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-free-assets-'));
    const project = join(dir, 'project');
    await cp(source, project, { recursive: true });
    const folder = join(project, '.ethlete/design', PRODUCT);
    const start = join(folder, 'pages/start');
    const round = join(start, 'layouts-round-2');
    await mkdir(round, { recursive: true });
    await mkdir(join(folder, 'data'), { recursive: true });
    await mkdir(join(folder, 'assets/images'), { recursive: true });
    const fixture = `<section class="bilder" data-section="bilder" data-section-name="Bilder">
    <h1>Bildauswahl</h1>
    <div class="karten">@for (one of bilder(); track one.titel) {
      <article [attr.data-row]="one.titel"><studio-media kind="image" [asset]="one.bild" purpose="Vorschau" aspect="2:3" label="Vorschau" class="poster"></studio-media>
        <h2>{{ one.titel }}</h2></article>
    }</div>
    <studio-media kind="image" asset="direkt" purpose="Detail" aspect="3:2" label="Detail" class="direkt"></studio-media>
    <img class="gebunden" [src]="'assets/images/bound.png' | assetUrl" alt="Detail" />
    <div class="hintergrund" [style.background-image]="'url(' + ('assets/images/detail.png' | assetUrl) + ')'">Detail</div>
  </section>`;
    const css = `.bilder { padding: 24px; font: 16px system-ui; color: var(--et-surface-text, CanvasText); background: var(--et-surface-background, Canvas); }
    .karten { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
    .poster { width: 100%; } .direkt, .gebunden, .hintergrund { width: 72px; height: 48px; display: inline-block; }`;
    await writeFile(
      join(round, 'variante-a.json'),
      JSON.stringify({ name: 'Bilder', why: 'Drei Vorschauen im Raster.' }),
    );
    await writeFile(join(round, 'variante-a.html'), fixture);
    await writeFile(join(round, 'variante-a.css'), css);
    await writeFile(
      join(folder, 'data/bilder.json'),
      JSON.stringify({
        name: 'Bilder',
        fields: { titel: 'Titel', bild: 'Bild' },
        images: ['bild'],
        rows: [
          { titel: 'Koralle', bild: 'koralle' },
          { titel: 'Moos', bild: ' moos ' },
          { titel: 'Offen', bild: 'offen' },
        ],
      }),
    );
    const coral = [208, 73, 54];
    const moss = [62, 153, 71];
    const swapped = [39, 93, 179];
    const detail = [176, 112, 43];
    await writeFile(join(folder, 'assets/images/koralle.png'), solidPngOf(20, 30, coral));
    await writeFile(join(folder, 'assets/images/moos.png'), solidPngOf(20, 30, moss));
    await writeFile(join(folder, 'assets/images/detail.png'), solidPngOf(20, 30, detail));
    const boundFile = join(folder, 'assets/images/bound.png');
    await writeFile(boundFile, solidPngOf(20, 30, detail));
    await writeFile(
      join(folder, 'assets/images.json'),
      JSON.stringify({
        images: {
          koralle: { file: 'images/koralle.png' },
          moos: { file: 'images/moos.png' },
          offen: { file: 'images/offen.png' },
          direkt: { file: 'images/detail.png' },
        },
      }),
    );
    const page = await openStudio(t, dir, project);
    const root = await waitFor(
      async () => page.frames().find((frame) => frame.url().includes('canvas.html')),
      'canvas',
    );
    const variants = ['desktop', 'phone'].map((device) => root.locator(`[data-frame-id="r2:variante-a:${device}"]`));
    await waitFor(
      async () => (await variants[0].locator('h1').textContent({ timeout: 500 })) === 'Bildauswahl',
      'variant painted',
      25_000,
    );
    assert.equal(await variants[0].locator('[data-design-host]').count(), 1, 'row images mount on the Angular path');
    const picturesOf = (variant, selector) =>
      variant.locator(selector).evaluateAll((pictures) =>
        pictures.map((img) => {
          if (!img.complete || !img.naturalWidth) return null;
          const canvas = img.ownerDocument.createElement('canvas');
          canvas.width = canvas.height = 1;
          const context = canvas.getContext('2d');
          context.drawImage(img, 0, 0, 1, 1);

          return {
            state: img.dataset.imageState ?? null,
            id: img.dataset.image ?? null,
            src: img.currentSrc,
            pixel: [...context.getImageData(0, 0, 1, 1).data].slice(0, 3),
          };
        }),
      );
    const before = await Promise.all(
      variants.map((variant) =>
        waitFor(async () => {
          const pictures = await picturesOf(variant, 'studio-media.poster img');

          return pictures.length === 3 && pictures.every(Boolean) ? pictures : null;
        }, 'three rendered row pictures'),
      ),
    );
    await t.test('a padded row image ID resolves to the registered image', () => {
      for (const [, second] of before) {
        assert.deepEqual([second.id, second.state, second.pixel], ['moos', 'real', moss]);
      }
    });
    await t.test('an image loop exposes its dataset and places each article in the grid', async () => {
      for (const variant of variants) {
        const layout = await variant.locator('.karten').evaluate((grid) => {
          const rows = [...grid.querySelectorAll('[data-row]')];
          const cards = [...grid.querySelectorAll('article')].map((card) => card.getBoundingClientRect());

          return {
            sets: [...grid.querySelectorAll('article')].map((card) => card.getAttribute('data-set')),
            rowDisplays: rows.map((row) => getComputedStyle(row).display),
            acrossGrid: cards.every((card, index) => !index || card.left > cards[index - 1].left),
          };
        });
        assert.deepEqual(layout, {
          sets: ['bilder', 'bilder', 'bilder'],
          rowDisplays: ['block', 'block', 'block'],
          acrossGrid: true,
        });
      }
    });
    for (const [index, variant] of variants.entries()) {
      const [first, , missing] = before[index];
      assert.deepEqual(first.pixel, coral);
      assert.match(first.src, /\/@fs\/.*\/assets\/images\/koralle\.png\?v=/u);
      assert.deepEqual([first.state, missing.state], ['real', 'placeholder']);
      assert.match(missing.src, /^data:image\/svg\+xml/u);
      assert.equal(await variant.locator('studio-media.poster img').last().getAttribute('alt'), 'Vorschau');
      assert.deepEqual(await variant.locator('[data-row] h2').allTextContents(), ['Koralle', 'Moos', 'Offen']);
      const bound = await waitFor(async () => (await picturesOf(variant, 'img.gebunden'))[0], 'bound asset');
      assert.deepEqual(bound.pixel, detail);
      const direct = await waitFor(
        async () => (await picturesOf(variant, 'studio-media.direkt img'))[0],
        'image by asset ID',
      );
      assert.deepEqual(direct.pixel, detail);
      assert.match(
        await variant.locator('.hintergrund').evaluate((element) => getComputedStyle(element).backgroundImage),
        /\/@fs\/.*\/assets\/images\/detail\.png/u,
      );
    }
    await adoptOption(folder, { step: 'startseite', round: 2, id: 'variante-a' });
    const adopted = ['desktop', 'phone'].map((device) => root.locator(`[data-frame-id="page:${device}"]`));
    const hosts = await Promise.all(
      adopted.map((variant) => variant.locator('[data-design-host] > *').elementHandle()),
    );
    await page.evaluate(
      (bytes) => {
        const shell = window.ng.getComponent(document.querySelector('et-studio-shell'));
        assertImageIsListed(shell.chat().images);

        function assertImageIsListed(images) {
          if (!images.some(({ id, file }) => id === 'koralle' && file === 'images/koralle.png')) {
            throw new Error('Das Bild der freien Seite fehlt unter Bilder');
          }
        }

        return window.studioV3.swapImage({
          key: shell.chat().key,
          productId: 'product-a',
          id: 'koralle',
          name: 'neu.png',
          bytes: new Uint8Array(bytes),
        });
      },
      [...solidPngOf(20, 30, swapped)],
    );
    for (const [index, variant] of adopted.entries()) {
      const after = await waitFor(async () => {
        const [first, second] = await picturesOf(variant, 'studio-media[label="Vorschau"] img');

        return first?.pixel.join() === swapped.join() ? [first, second] : null;
      }, 'same-file swap reaches the open frame');
      assert.notEqual(after[0].src, before[index][0].src);
      assert.deepEqual(after[1], before[index][1]);
      assert.equal(
        await variant.locator('[data-design-host] > *').evaluate((element, before) => element === before, hosts[index]),
        true,
      );
    }
    await t.test('a same-path replacement refreshes a bound asset on the mounted frames', async () => {
      const bound = await Promise.all(
        adopted.map((variant) =>
          waitFor(
            async () => (await picturesOf(variant, 'img[alt="Detail"]:not(studio-media img)'))[0],
            'adopted asset',
          ),
        ),
      );
      await writeFile(`${boundFile}.next`, solidPngOf(20, 30, swapped));
      await rename(`${boundFile}.next`, boundFile);
      for (const [index, variant] of adopted.entries()) {
        const updated = await waitFor(
          async () => {
            const [image] = await picturesOf(variant, 'img[alt="Detail"]:not(studio-media img)');

            return image?.pixel.join() === swapped.join() ? image : null;
          },
          'bound asset repainted',
          12_000,
        );
        assert.notEqual(updated.src, bound[index].src);
        assert.equal(
          await variant
            .locator('[data-design-host] > *')
            .evaluate((element, before) => element === before, hosts[index]),
          true,
        );
      }
    });
    const assetShot = process.env['STUDIO_V3_FREE_ASSETS_SHOT'];
    if (assetShot) await adopted[0].locator('.bilder').screenshot({ path: assetShot });
  },
);
