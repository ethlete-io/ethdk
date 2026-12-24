import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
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
const withNames = (files) =>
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

async function* chunkPixelsOf(t, pages, { shotDir, change, act }) {
  const dir = await mkdtemp(join(tmpdir(), 'studio-split-pixels-'));
  const design = join(dir, 'project', '.ethlete', 'design');
  await mkdir(design, { recursive: true });
  const rows = [];
  for (const [index, page] of pages.entries()) {
    const key = `s${index + 1}`;
    try {
      rows.push({ page, key, crossing: await writeBoth(design, page, key, change) });
    } catch (error) {
      rows.push({ page, key, error: error.message });
    }
  }
  const products = rows
    .filter(({ error }) => !error)
    .flatMap(({ key }) => ['whole', 'split'].map((side) => [`${key}-${side}`, { base: '@ethlete/components' }]));
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: Object.fromEntries(products) }));
  if (shotDir) await mkdir(shotDir, { recursive: true });
  const { page: studio } = await launchCanvasApp(t, { dir, project: join(dir, 'project') });
  t.after(() => rm(dir, { recursive: true, force: true }));
  const canvasOf = () => studio.frames().find((frame) => frame.url().includes('canvas.html'));

  let drawn = false;
  const shotsOf = async (product, name, page) => {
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
    await studio.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const { selector } = designClassOf(freePageNamesOf(product, 'start'));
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
      const height = await box.evaluate((element) =>
        Math.max(
          element.offsetHeight,
          ...[...element.querySelectorAll('[data-frame-scroll]')].map((scroll) => scroll.scrollHeight),
        ),
      );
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
      const png = await box.screenshot({ animations: 'disabled' });
      if (shotDir) await writeFile(join(shotDir, `${name}-${device}.png`), png);
      const parts = await box.locator('[data-part-id]').count();
      await box.evaluate((element) => {
        document.querySelector('#shot').remove();
        element.removeAttribute('data-shot');
        element.parentElement.removeAttribute('data-shot-stage');
      });
      shots[device] = { ...(await bitmapOf(png)), pictures, parts };
    }

    return shots;
  };

  for (const { page, key, crossing, error } of rows) {
    if (error) {
      yield { id: page.id, error };
      continue;
    }
    try {
      const whole = await shotsOf(`${key}-whole`, `${page.id}-whole`, page);
      const split = await shotsOf(`${key}-split`, `${page.id}-split`, page);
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
    : `| ${id} | ${cellOf(devices.desktop)} | ${cellOf(devices.phone)} | img ${devices.desktop.pictures.map(({ images, shown }) => `${shown}/${images}`).join(' = ')} | parts ${devices.desktop.parts.join(' = ')} | ${crossing.length ? 'crossing' : ''} |`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [list, ...ids] = process.argv.slice(2);
  const pages = JSON.parse(await readFile(list, 'utf8')).filter(({ id }) => !ids.length || ids.includes(id));
  for await (const row of splitPixelsOf(pages, { shotDir: process.env['STUDIO_V3_SPLIT_SHOTS'] ?? null }))
    console.log(pixelRowOf(row));
}
