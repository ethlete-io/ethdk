import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { slugOf } from './seed-images.mjs';

const source = fileURLToPath(new URL('./fixtures/video-logo-project', import.meta.url));
const pageFixture = readFileSync(new URL('./fixtures/row-images-page.json', import.meta.url), 'utf8');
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
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

test('a repeat with a row image renders each row with its own picture', { timeout: 240_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-row-images-'));
  const project = join(dir, 'project');
  await cp(source, project, { recursive: true });
  const folder = join(project, '.ethlete/design', PRODUCT);
  await mkdir(join(folder, 'pages/start'), { recursive: true });
  await mkdir(join(folder, 'data'), { recursive: true });
  await writeFile(join(folder, 'pages/start/page.json'), pageFixture);
  if (seeded) {
    for (const set of ['highlights', 'neu-hinzugefuegt'])
      await cp(join(seeded, 'data', `${set}.json`), join(folder, 'data', `${set}.json`));
    await cp(join(seeded, 'assets', 'images'), join(folder, 'assets', 'images'), { recursive: true });
    await cp(join(seeded, 'assets', 'images.json'), join(folder, 'assets', 'images.json'));
  } else {
    await placeImages(folder);
  }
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
  const root = await waitFor(async () => {
    const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

    return frame && (await frame.locator('[data-frame-id="page:desktop"] [data-section-id="neu"]').count())
      ? frame
      : null;
  }, 'page frames');
  const sectionOf = (device, id) => root.locator(`[data-frame-box="page:${device}"] [data-section-id="${id}"]`);

  const newRows = JSON.parse(readFileSync(join(folder, 'data', 'neu-hinzugefuegt.json'), 'utf8')).rows;
  const posters = sectionOf('desktop', 'neu').locator('[data-image]');
  await waitFor(async () => (await posters.count()) === newRows.length, 'one poster per row');
  const shown = await waitFor(async () => {
    const all = await posters.evaluateAll((elements) =>
      elements.map((element) => ({
        id: element.getAttribute('data-image'),
        state: element.getAttribute('data-image-state'),
        src: element.querySelector('img')?.currentSrc ?? '',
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
  const fit = await posters
    .first()
    .locator('img')
    .evaluate((img) => getComputedStyle(img).objectFit);
  assert.equal(fit, 'cover');

  const art = sectionOf('desktop', 'hero').locator('[data-image^="titelart-"]').first();
  await waitFor(async () => (await art.getAttribute('data-image-state')) === 'real', 'real title art');
  const artShown = await art.locator('img').evaluate((img) => {
    const box = img.getBoundingClientRect();
    const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);

    return {
      fit: getComputedStyle(img).objectFit,
      drawn: [img.naturalWidth * scale, img.naturalHeight * scale],
      box: [box.width, box.height],
    };
  });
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
