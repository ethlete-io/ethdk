import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { designClassOf, freePageNamesOf } from '../design-component.mjs';
import { bitmapDiffOf } from './bitmap-diff.mjs';
import { isUnnamed } from '../split-components.mjs';
import { splitFilesOf } from '../split-page.mjs';
import { launchCanvasApp, waitFor } from './canvas-app.mjs';

const DEVICES = ['desktop', 'phone'];
const MARGIN = 200;
const PAGES_PER_STUDIO = 7;

const writeFiles = async (product, files) => {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(product, path)), { recursive: true });
    await writeFile(join(product, path), text);
  }
};

const COMPONENT_JSON = /^components\/([^/]+)\/\1\.json$/u;

/** `files` with a name on every component: Studio asks for the missing ones when it opens a product, and then writes and mounts the page again. */
export const withNames = (files) =>
  Object.fromEntries(
    Object.entries(files).map(([path, text]) => {
      const id = COMPONENT_JSON.exec(path)?.[1];
      const json = id && JSON.parse(text);

      return [path, json && isUnnamed(json.name) ? JSON.stringify({ ...json, name: `Named ${id}` }) : text];
    }),
  );

const readOr = (path) => readFile(path, 'utf8').catch(() => null);

const bitmapOf = async (png) => {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

  return { width: info.width, height: info.height, bitmap: data };
};

/** Writes `page` (`{ id, html, product }`: a free page file with its css and component beside it, and the product it belongs to) as two products: one whole, one split. */
const writeBoth = async (design, page, key, change) => {
  const html = await readFile(page.html, 'utf8');
  const css = (await readOr(page.html.replace(/html$/u, 'css'))) ?? '';
  const source = await readOr(page.html.replace(/html$/u, 'component.ts'));
  const { files, crossing } = splitFilesOf({ html, css });
  const whole = {
    'pages/start/page.json': '{ "free": true }',
    'pages/start/page.html': html,
    'pages/start/page.css': css,
  };
  for (const [side, own] of Object.entries({ whole, split: withNames(change ? change(files, page) : files) })) {
    const product = join(design, `${key}-${side}`);
    await cp(page.product, product, { recursive: true });
    for (const dir of ['pages', 'elements', 'components'])
      await rm(join(product, dir), { recursive: true, force: true });
    // An older product can hold an icon round that today's icon names refuse; no page reads it.
    const start = join(product, 'start');
    for (const file of await readdir(start).catch(() => []))
      if (/^icons-round-/u.test(file)) await rm(join(start, file), { recursive: true });
    await writeFiles(product, { ...(source ? { 'pages/start/page.component.ts': source } : {}), ...own });
    await writeFile(join(product, 'product.json'), JSON.stringify({ name: `${key}-${side}` }));
  }

  return crossing;
};

const COMPONENT_FILE = /^[^/]+\/[^/]+\.json$/u;

/** Copies the ready products of `sides` beside each other. */
const copySides = async (design, sides) => {
  for (const folder of new Set(Object.values(sides).map((side) => side.folder))) {
    const product = join(design, basename(folder));
    await cp(folder, product, { recursive: true });
    const components = join(product, 'components');
    const paths = await readdir(components, { recursive: true }).catch(() => []);
    const read = paths
      .filter((path) => COMPONENT_FILE.test(path))
      .map(async (path) => [`components/${path}`, await readFile(join(components, path), 'utf8')]);
    await writeFiles(product, withNames(Object.fromEntries(await Promise.all(read))));
    await writeFile(join(product, 'product.json'), JSON.stringify({ name: basename(folder) }));
  }
};

/** Holds every video of `element` at its first picture and drops what a scroll position or an endless animation drives. */
const still = async (element) => {
  const videos = [...element.querySelectorAll('video')];
  await Promise.all(
    videos.map(async (video) => {
      video.preload = 'auto';
      video.play = () => Promise.resolve();
      video.pause();
      if (video.error) return;
      if (video.readyState < 2)
        await new Promise((resolve) => {
          video.addEventListener('loadeddata', resolve, { once: true });
          video.addEventListener('error', resolve, { once: true });
        });
      if (video.error) return;
      const seeked = new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }));
      video.currentTime = 0;
      await seeked;
    }),
  );
  for (const animation of element.getAnimations({ subtree: true })) {
    const isEndless = animation.effect.getComputedTiming().endTime === Infinity;
    if (isEndless || animation.timeline !== document.timeline) animation.cancel();
    else animation.finish();
  }

  return videos.length;
};

/** The full height of the frame `element`, once its fonts and pictures are there and it no longer grows. */
const settledHeightOf = async (element) => {
  const heightOf = () =>
    Math.max(
      element.offsetHeight,
      ...[...element.querySelectorAll('[data-frame-scroll]')].map((scroll) => scroll.scrollHeight),
    );
  for (let last = null, equal = 0; ;) {
    await document.fonts.ready;
    await Promise.all([...element.querySelectorAll('img')].map((image) => image.decode().catch(() => undefined)));
    const height = heightOf();
    equal = height === last ? equal + 1 : 0;
    if (equal === 4) return height;
    last = height;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
};

async function* chunkPixelsOf(t, pages, { shotDir, change, act }) {
  const dir = await mkdtemp(join(tmpdir(), 'studio-split-pixels-'));
  const design = join(dir, 'project', '.ethlete', 'design');
  await mkdir(design, { recursive: true });
  const rows = [];
  for (const [index, page] of pages.entries()) {
    const key = `s${index + 1}`;
    const names = page.sides
      ? { whole: basename(page.sides.whole.folder), split: basename(page.sides.split.folder) }
      : { whole: `${key}-whole`, split: `${key}-split` };
    try {
      const crossing = page.sides ? await copySides(design, page.sides) : await writeBoth(design, page, key, change);
      rows.push({ page, names, crossing });
    } catch (error) {
      rows.push({ page, names, error: error.message });
    }
  }
  const products = rows
    .filter(({ error }) => !error)
    .flatMap(({ names }) => Object.values(names).map((name) => [name, { base: '@ethlete/components' }]));
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: Object.fromEntries(products) }));
  if (shotDir) await mkdir(shotDir, { recursive: true });
  const { page: studio } = await launchCanvasApp(t, {
    dir,
    project: join(dir, 'project'),
    // With partial raster Chromium redraws only the changed part of a tile: the edges of an equal page differ.
    args: ['--disable-partial-raster'],
  });
  t.after(() => rm(dir, { recursive: true, force: true }));
  const canvasOf = () => studio.frames().find((frame) => frame.url().includes('canvas.html'));

  let drawn = false;
  const shotsOf = async (product, name, page, { pageId = 'start', title = 'Startseite' } = {}) => {
    await studio.setViewportSize({ width: 1600, height: 1000 });
    // Elements of two products with the same tag, id and shape get the same Angular style scope: in one document the
    // sheet of the first would stand in for a rule the second lost.
    if (drawn) await studio.reload();
    drawn = true;
    const option = studio.locator('et-select-option').filter({ hasText: product }).first();
    // The list can close while its product loads, so an option that does not take the click opens it again.
    await waitFor(async () => {
      if (!(await option.isVisible())) await studio.locator('et-select').first().click({ timeout: 5000 });
      await option.click({ timeout: 5000 });

      return true;
    }, `the product ${product} in the list`);
    await studio.getByText(title, { exact: true }).first().click({ timeout: 30_000 });
    const { selector } = designClassOf(freePageNamesOf(product, pageId));
    const shots = {};
    for (const device of DEVICES) {
      const site = () => canvasOf().locator(`[data-frame-id="page:${device}"][data-ready] ${selector}`);
      await waitFor(() => site().count(), `${product} ${device}`, 60_000).catch(async (error) => {
        const said = await canvasOf()
          ?.locator('body')
          .innerText()
          .catch(() => '');
        if (shotDir) await studio.screenshot({ path: join(shotDir, `${name}-error.png`) });
        throw new Error(`${error.message}: ${said?.slice(0, 300)}`);
      });
    }
    if (act) {
      const frame = canvasOf().locator('[data-frame-box="page:desktop"]');
      const operated = canvasOf().locator(
        '[data-operating] [data-frame-id="page:desktop"], [data-frame-id="page:desktop"][data-operating], [data-frame-box="page:desktop"][data-operating]',
      );
      await waitFor(async () => {
        const { x, y, width } = await frame.boundingBox();
        await studio.mouse.dblclick(x + width / 2, y + 40);

        return operated.count();
      }, `${product} in use`);

      return act(page, frame, join(design, product));
    }
    await studio.locator('iframe[src*="canvas.html"]').evaluate((iframe) => {
      iframe.popover = 'manual';
      iframe.showPopover();
      iframe.style.cssText =
        'position:fixed;inset:0;width:100vw;height:100vh;max-width:none;border:0;margin:0;padding:0';
    });
    for (const device of DEVICES) {
      const box = canvasOf().locator(`[data-frame-box="page:${device}"]`);
      const height = await box.evaluate(settledHeightOf);
      await studio.setViewportSize({ width: 1400, height: height + MARGIN });
      // Both frames are drawn at scale 1 in the same place: another zoom or offset changes the anti-aliasing.
      const pictures = await box.evaluate(async (element, full) => {
        await document.fonts.ready;
        // Chromium draws a file that stands on the page twice from one scaled copy, so equal pages differ in a few pixels.
        [...element.querySelectorAll('img')].forEach((image, index) => {
          if (!/^(?:data|blob):/u.test(image.src))
            image.src = `${image.src}${image.src.includes('?') ? '&' : '?'}image=${index}`;
        });
        await Promise.all([...element.querySelectorAll('img')].map((image) => image.decode().catch(() => undefined)));
        element.parentElement.setAttribute('data-shot-stage', '');
        element.setAttribute('data-shot', '');
        // Studio writes the inline styles again on every resize, so only an `!important` sheet keeps the frame in place.
        const sheet = document.head.appendChild(document.createElement('style'));
        sheet.id = 'shot';
        sheet.textContent = `[data-shot-stage] { transform: none !important; }
[data-shot-stage] [data-frame-box]:not([data-shot]) { display: none !important; }
[data-shot] { left: 0 !important; top: 0 !important; transform: none !important; height: ${full}px !important; }`;
        const images = [...element.querySelectorAll('img')];

        return {
          images: images.length,
          shown: images.filter((image) => image.naturalWidth && image.offsetWidth).length,
        };
      }, height);
      await new Promise((resolve) => setTimeout(resolve, 700));
      const videos = await box.evaluate(still);
      const png = await box.screenshot({ animations: 'disabled' });
      if (shotDir) await writeFile(join(shotDir, `${name}-${device}.png`), png);
      const parts = await box.locator('[data-part-id]').count();
      await box.evaluate((element) => {
        document.querySelector('#shot').remove();
        element.removeAttribute('data-shot');
        element.parentElement.removeAttribute('data-shot-stage');
      });
      shots[device] = { ...(await bitmapOf(png)), pictures, parts, videos };
    }

    return shots;
  };

  for (const { page, names, crossing, error } of rows) {
    if (error) {
      yield { id: page.id, error };
      continue;
    }
    try {
      const whole = await shotsOf(names.whole, `${page.id}-whole`, page, page.sides?.whole);
      const split = await shotsOf(names.split, `${page.id}-split`, page, page.sides?.split);
      if (act) {
        yield { id: page.id, crossing, acted: { whole, split } };
        continue;
      }
      const devices = Object.fromEntries(
        DEVICES.map((device) => [
          device,
          {
            ...bitmapDiffOf(whole[device], split[device]),
            height: whole[device].height,
            pictures: [whole[device].pictures, split[device].pictures],
            parts: [whole[device].parts, split[device].parts],
            videos: [whole[device].videos, split[device].videos],
          },
        ]),
      );
      yield { id: page.id, crossing, devices };
    } catch (failure) {
      yield { id: page.id, crossing, error: failure.message };
    }
  }
}

/**
 * Draws each of `pages` whole and split in the same Studio, both as Angular components, and yields per page
 * `{ id, crossing, devices: { desktop, phone } }`: the `bitmapDiffOf` of the full page height, the number of pictures
 * that show in both and the page height, or `error` when a side does not paint. `change` edits the split files before they are drawn.
 * A page with `sides` (`{ whole, split }`, each `{ folder, pageId, title }`) is not split here: each side draws the page `title` of a product folder as it stands.
 * With `act(page, frame, folder)` nothing is measured: it runs on the desktop frame of each side, the product in `folder`, while that is in use, and a row holds `acted: { whole, split }`.
 */
export async function* splitPixelsOf(pages, { shotDir = null, change = null, act = null } = {}) {
  for (let from = 0; from < pages.length; from += PAGES_PER_STUDIO) {
    const after = [];
    try {
      yield* chunkPixelsOf({ after: (done) => void after.push(done) }, pages.slice(from, from + PAGES_PER_STUDIO), {
        shotDir,
        change,
        act,
      });
    } finally {
      for (const done of after) await done();
    }
  }
}

const cellOf = ({ pixels, size, box, height }) =>
  size
    ? `size ${size.join(' ')}`
    : `${pixels}/${height}${pixels ? ` (${[box.left, box.top, box.right, box.bottom].join(',')})` : ''}`;

/** One table row for a result of `splitPixelsOf`. */
const pixelRowOf = ({ id, error, crossing = [], devices }) =>
  error
    ? `| ${id} | ERROR ${error.replaceAll(/\s+/gu, ' ').slice(0, 400)} |`
    : `| ${id} | ${cellOf(devices.desktop)} | ${cellOf(devices.phone)} | img ${devices.desktop.pictures.map(({ images, shown }) => `${shown}/${images}`).join(' = ')} | parts ${devices.desktop.parts.join(' = ')} | videos ${devices.desktop.videos.join(' = ')} | ${crossing.length ? 'crossing' : ''} |`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [list, ...ids] = process.argv.slice(2);
  const pages = JSON.parse(await readFile(list, 'utf8')).filter(({ id }) => !ids.length || ids.includes(id));
  for await (const row of splitPixelsOf(pages, { shotDir: process.env['STUDIO_V3_SPLIT_SHOTS'] ?? null }))
    console.log(pixelRowOf(row));
}
