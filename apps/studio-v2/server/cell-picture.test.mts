import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import {
  cellPicturesOf,
  MAX_TILE_HEIGHT,
  READABLE_HEIGHT,
  MIN_READABLE_SCALE,
  tileRowsOf,
  forgetStudioUrl,
  recordStudioUrl,
  renderedOrFailed,
  studioUrlOf,
  unchangedUsersOf,
  unshownTextOf,
} from './cell-picture.mts';
import { contactSheetsOf } from './contact-sheet.mts';
import { recordSwitchFailures } from './sketch-clipped.mts';
import { pixelsOfPng, pixelsWithin } from './picture-compare.mts';
import { runningStudioOf } from './running-studio.mts';
import { chromium, type Locator, type Page } from 'playwright';
import { foldedUsersOf, type UserCrops } from './unchanged-users.mts';

const scratch = mkdtempSync(join(tmpdir(), 'cell-pictures-test-'));
const tempKey = process.platform === 'win32' ? 'TEMP' : 'TMPDIR';
const originalTemp = process.env[tempKey];

before(() => {
  process.env[tempKey] = scratch;
});

after(() => {
  if (originalTemp === undefined) delete process.env[tempKey];
  else process.env[tempKey] = originalTemp;
  rmSync(scratch, { recursive: true, force: true });
});

test('a Studio that vite binds to ::1 only answers at its recorded URL', async (t) => {
  const server = createServer((_, reply) => reply.end());
  await new Promise<void>((done) => server.listen(0, '::1', done));
  t.after(() => server.close());

  const answer = await fetch(studioUrlOf(server.address() as AddressInfo), { method: 'HEAD' });

  assert.equal(answer.status, 200);
});

const CROPPED_CELL = `<!doctype html><body style="margin:0">
<section data-round>
  <et-direction-cell data-layout-measured data-direction="a" style="display:block;padding:24px">
    <div data-part-crop style="overflow:clip;width:320px;height:90px">
      <div data-sk-frame style="width:1440px;height:1900px;margin-top:-600px;background:#eee">
        <div data-direction-root><div style="height:90px;margin-top:600px;background:#36c">Callout</div></div>
      </div>
    </div>
  </et-direction-cell>
</section>`;

test('the picture of a cell that crops its page user is the crop, not the page behind it', async (t) => {
  const server = createServer((_, reply) => reply.setHeader('content-type', 'text/html').end(CROPPED_CELL));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const designRoot = mkdtempSync(join(tmpdir(), 'cell-picture-'));
  t.after(() => {
    server.close();
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
  });
  recordStudioUrl(designRoot, server.address());

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'blog',
    'components-callout',
    ['a'],
    designRoot,
    [],
    10000,
  );

  assert.equal(missing, null);
  const png = readFileSync(pictures[0]?.file ?? '');
  assert.deepEqual({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }, { width: 320, height: 90 });
});

const servedCells = async (t: { after: (fn: () => void) => void }, html: string) => {
  const server = createServer((_, reply) => reply.setHeader('content-type', 'text/html').end(html));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const designRoot = mkdtempSync(join(tmpdir(), 'cell-picture-'));
  t.after(() => {
    server.close();
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
  });
  recordStudioUrl(designRoot, server.address());
  return designRoot;
};

const TALL_CELL = `<!doctype html><body style="margin:0;background:#0f0f0f">
<section data-round>
  <et-direction-cell data-layout-measured data-direction="a" style="display:block">
    <div data-sk-frame style="width:572px;height:5000px;background:#fff">
      <div data-direction-root><div style="height:5000px;background:linear-gradient(#fff,#000)">Page</div></div>
    </div>
  </et-direction-cell>
</section>`;

test('a page cell taller than a model reads is also pictured as stacked tiles, each at full width, as radwerk-9 572 x 5000', async (t) => {
  const designRoot = await servedCells(t, TALL_CELL);

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'radwerk',
    'pages-termin-buchen',
    ['a'],
    designRoot,
    [],
    10000,
  );

  assert.equal(missing, null);
  const whole = pixelsOfPng(readFileSync(pictures[0]?.file ?? ''));
  assert.deepEqual({ width: whole.width, height: whole.height }, { width: 572, height: 5000 });
  const tiles = (pictures[0]?.tiles ?? []).map((file) => pixelsOfPng(readFileSync(file)));
  assert.ok(tiles.length >= 4);
  for (const tile of tiles) {
    assert.equal(tile.width, 572);
    assert.ok(tile.height <= MAX_TILE_HEIGHT && tile.height <= READABLE_HEIGHT);
  }
  const first = tiles[0];
  assert.deepEqual(first?.data, pixelsWithin(whole, { x: 0, y: 0, width: 572, height: first?.height ?? 0 }).data);
  assert.ok((tiles.at(-1)?.height ?? 0) > 0);
});

test('a picture is tiled only when the downscale shrinks it by more than 15 percent, as the 119 x 1778 logo board stays whole (B1708)', () => {
  const limit = Math.floor(READABLE_HEIGHT / MIN_READABLE_SCALE);
  assert.deepEqual(tileRowsOf(1778), []);
  assert.deepEqual(tileRowsOf(limit), []);
  assert.ok(tileRowsOf(limit + 1).length >= 2);
  assert.ok(tileRowsOf(5000).length >= 4);
});

const STICKY_HEADER_PAGE = `<!doctype html><html><head><style>
  html, body { margin: 0; height: 100%; background: #0f0f0f; }
  main { height: 1600px; overflow: auto; }
</style></head><body><main>
<header style="position:sticky;top:-20px;z-index:1;margin-top:-20px;height:128px;background:#111111;padding-top:20px"><div><h2 data-sketch-title>Termin buchen</h2></div></header>
<div style="height:300px"></div>
<section data-round>
  <et-direction-cell data-layout-measured data-direction="a" style="display:block">
    <div data-sk-frame style="width:390px;height:4100px;background:#fff">
      <div data-direction-root><div style="height:4100px;background:#fff">Page</div></div>
    </div>
  </et-direction-cell>
</section></main></body></html>`;

const barRowsOf = async (t: Parameters<typeof servedCells>[0], html: string) => {
  const designRoot = await servedCells(t, html);
  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'radwerk',
    'pages-termin-buchen',
    ['a'],
    designRoot,
    [],
    10000,
  );
  assert.equal(missing, null);
  const picture = pixelsOfPng(readFileSync(pictures[0]?.file ?? ''));
  const dark = (row: number) => {
    const at = (row * picture.width + 100) * 4;
    return (picture.data[at] ?? 255) < 40;
  };

  return Array.from({ length: 160 }, (_, row) => row).filter(dark).length;
};

test('a cell picture shows the page and not the sticky sketch header over its top, as radwerk-9 390 x 4100', async (t) => {
  assert.equal(await barRowsOf(t, STICKY_HEADER_PAGE), 0);
});

test('a short cell picture has no tiles', async (t) => {
  const designRoot = await servedCells(t, CROPPED_CELL);

  const { pictures } = await cellPicturesOf(designRoot, 'blog', 'components-callout', ['a'], designRoot, [], 10000);

  assert.equal(pictures[0]?.tiles, undefined);
});

const FRACTIONAL_CELL = `<!doctype html><body style="margin:0;background:#0f0f0f">
<section data-round>
  <et-direction-cell data-layout-measured data-direction="a" style="display:block;padding-top:100.6px">
    <div data-sk-frame style="width:300px;height:808.75px;background:#fff">
      <div data-direction-root><div style="height:808.75px;background:#fff">Page</div></div>
    </div>
  </et-direction-cell>
</section>`;

test('the picture of a cell at a fractional offset starts and ends on the cell, never on the page behind it', async (t) => {
  const designRoot = await servedCells(t, FRACTIONAL_CELL);

  const { pictures, missing } = await cellPicturesOf(designRoot, 'blog', 'pages-orders', ['a'], designRoot, [], 10000);

  assert.equal(missing, null);
  const { width, height, data } = pixelsOfPng(readFileSync(pictures[0]?.file ?? ''));
  const redOf = (x: number, y: number) => data[(y * width + x) * 4];
  assert.deepEqual(
    { top: redOf(0, 0), topRight: redOf(width - 1, 0), bottom: redOf(0, height - 1), height },
    { top: 255, topRight: 255, bottom: 255, height: 808 },
  );
});

test('the next cell picture removes eight-day-old folders and keeps fresh folders', async (t) => {
  const designRoot = await servedCells(t, CROPPED_CELL);
  const pictureRoot = join(scratch, 'studio-v2-pictures');
  const staleFolder = join(pictureRoot, 'eight-days-old');
  const freshFolder = join(pictureRoot, 'fresh');
  mkdirSync(staleFolder, { recursive: true });
  mkdirSync(freshFolder);
  const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
  utimesSync(staleFolder, eightDaysAgo, eightDaysAgo);

  const { missing, pictures } = await cellPicturesOf(designRoot, 'blog', 'components-callout', ['a']);

  assert.equal(missing, null);
  assert.equal(pictures.length, 1);
  assert.equal(existsSync(staleFolder), false, 'the eight-day-old folder should be removed');
  assert.equal(existsSync(freshFolder), true, 'the fresh folder should remain');

  const firstPicture = pictures[0]?.file ?? '';
  const pictureFolder = dirname(firstPicture);
  utimesSync(pictureFolder, eightDaysAgo, eightDaysAgo);
  const reused = await cellPicturesOf(designRoot, 'blog', 'components-notice', ['a']);

  assert.equal(reused.missing, null);
  assert.equal(dirname(reused.pictures[0]?.file ?? ''), pictureFolder);
  assert.equal(existsSync(firstPicture), true, 'the reused folder should keep its existing picture');
  assert.ok(statSync(pictureFolder).mtimeMs > eightDaysAgo.getTime(), 'the reused folder should be refreshed');
});

const SIDEBAR_RED = [255, 0, 0] as const;
const DRAWING_BLUE = [51, 102, 204] as const;

const WIDTH_CELL = (width: string, frameWidth: number, check = false) => `
  <et-direction-cell data-layout-measured data-direction="a" data-width="${width}"${check ? ' data-width-check class="pointer-events-none fixed top-0 left-0 opacity-0"' : ''}
    style="display:block;padding:12px;${check ? 'position:fixed;top:0;left:0;opacity:0;pointer-events:none' : ''}">
    <div data-sk-frame style="width:${frameWidth}px;height:200px;background:#fff">
      <div data-direction-root><div style="height:80px;background:rgb(${DRAWING_BLUE.join(',')})">Kopfleiste</div></div>
    </div>
  </et-direction-cell>`;

const ELEMENT_ROUND = `<!doctype html><body style="margin:0;display:flex">
<nav style="width:340px;height:1000px;flex:none;background:rgb(${SIDEBAR_RED.join(',')})">Seitenleiste</nav>
<section data-round style="display:flex;gap:24px">
  ${WIDTH_CELL('phone', 390)}${WIDTH_CELL('desktop', 1440)}${WIDTH_CELL('w320', 320, true)}
</section>`;

const holdsColour = ({ data }: { data: Uint8Array }, [red, green, blue]: readonly number[]) => {
  for (let at = 0; at < data.length; at += 4)
    if (data[at] === red && data[at + 1] === green && data[at + 2] === blue) return true;
  return false;
};

test('the describe picture of an element is a cell the round shows, never its hidden 320 px check cell', async (t) => {
  const designRoot = await servedCells(t, ELEMENT_ROUND);

  const { pictures, missing } = await cellPicturesOf(designRoot, 'tomflix', 'elements-kopfleiste', ['a']);

  assert.equal(missing, null);
  const pixels = pixelsOfPng(readFileSync(pictures[0]?.file ?? ''));
  assert.equal(holdsColour(pixels, SIDEBAR_RED), false, 'the picture should not show the sidebar');
  assert.equal(holdsColour(pixels, DRAWING_BLUE), true, 'the picture should show the drawing');
});

const ALONE_CELL = (drawingWidth: number) => `
  <et-direction-cell data-layout-measured data-direction="a" style="display:block;padding:12px">
    <div data-sk-frame style="width:fit-content;background:#fff">
      <div data-direction-root><div style="width:${drawingWidth}px;height:80px;background:rgb(${DRAWING_BLUE.join(',')})">Karte</div></div>
    </div>
  </et-direction-cell>`;

const ALONE_CHECK_CELL = (frameWidth: number, drawingWidth: number) => `
  <et-direction-cell data-layout-measured data-direction="a" data-width="w${frameWidth}" data-width-check
    class="pointer-events-none fixed top-0 left-0 opacity-0"
    style="display:block;padding:12px;position:fixed;top:0;left:0;opacity:0;pointer-events:none">
    <div data-sk-frame style="width:${frameWidth}px;height:200px;background:#fff">
      <div data-direction-root><div style="width:${drawingWidth}px;height:80px;background:rgb(${DRAWING_BLUE.join(',')})">Karte</div></div>
    </div>
  </et-direction-cell>`;

const COMPONENT_ROUND = (drawingWidth: number) => `<!doctype html><body style="margin:0;display:flex">
<nav style="position:relative;z-index:1;width:340px;height:1000px;flex:none;background:rgb(${SIDEBAR_RED.join(',')})">Seitenleiste</nav>
<section data-round style="display:flex;gap:24px">
  ${ALONE_CELL(drawingWidth)}${[320, 390, 1440].map((width) => ALONE_CHECK_CELL(width, drawingWidth)).join('')}
</section>`;

test('a component drawn at its own size is pictured at each product width from its hidden check cells', async (t) => {
  const designRoot = await servedCells(t, COMPONENT_ROUND(412));
  const widths = [
    { name: 'phone', width: 390, height: 844 },
    { name: 'desktop', width: 1440, height: 900 },
  ];

  const { pictures, unshown, missing } = await cellPicturesOf(
    designRoot,
    'tomflix',
    'components-poster-card',
    ['a'],
    designRoot,
    widths,
    5000,
  );

  assert.equal(missing, null);
  assert.deepEqual(unshown, []);
  assert.deepEqual(
    pictures.map(({ width, overflow }) => `${width?.name}: ${overflow.length}`),
    ['phone: 1', 'desktop: 0'],
  );
  for (const { file } of pictures) {
    const pixels = pixelsOfPng(readFileSync(file));
    assert.equal(holdsColour(pixels, SIDEBAR_RED), false, 'the picture should not show the sidebar');
    assert.equal(holdsColour(pixels, DRAWING_BLUE), true, 'the picture should show the drawing');
  }
});

const LOADING_CELL = (direction: string, rendersAfter: number | null) => `
  <et-direction-cell data-layout-measured data-direction="${direction}" style="display:block">
    <div data-sk-frame style="display:inline-block">
      <p data-cell-loading style="margin:0;width:240px;height:40px">Lädt …</p>
    </div>
  </et-direction-cell>
  ${
    rendersAfter === null
      ? ''
      : `<script>setTimeout(() => {
    document.querySelector('[data-direction="${direction}"] [data-sk-frame]').innerHTML =
      '<div data-direction-root><div style="width:300px;height:120px;background:#36c">Hero</div></div>';
  }, ${rendersAfter});</script>`
  }`;

test('the picture of a cell that is still loading waits for the drawing', async (t) => {
  const designRoot = await servedCells(
    t,
    `<!doctype html><body><section data-round>${LOADING_CELL('a', 800)}</section>`,
  );

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'blog',
    'components-hero',
    ['a'],
    designRoot,
    [],
    10000,
  );

  assert.equal(missing, null);
  const png = readFileSync(pictures[0]?.file ?? '');
  assert.deepEqual({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }, { width: 300, height: 120 });
});

test('a cell that never finishes loading is named and the other cells still get their picture', async (t) => {
  const designRoot = await servedCells(
    t,
    `<!doctype html><body><section data-round>${LOADING_CELL('a', null)}${LOADING_CELL('b', 0)}</section>`,
  );

  const { pictures, unshown, missing } = await cellPicturesOf(
    designRoot,
    'blog',
    'components-hero',
    ['a', 'b'],
    designRoot,
    [],
    1500,
  );

  assert.equal(missing, null);
  assert.deepEqual(
    pictures.map(({ direction }) => direction),
    ['b'],
  );
  assert.deepEqual(unshown, [{ direction: 'a', width: null, reason: 'the cell did not finish loading within 1.5 s' }]);
});

const PAGE_CELL = (width: string, px: number, drawn: boolean) => `
  <et-direction-cell data-layout-measured data-direction="c" data-width="${width}" style="display:block">
    <div data-sk-frame style="width:${px}px">
      ${drawn ? `<div data-direction-root><div style="height:120px;background:#36c">Termin buchen</div></div>` : ''}
    </div>
  </et-direction-cell>`;

test('a page cell Studio shows only after the find wait still gets its own wait to draw, as radwerk-8 phone 390', async (t) => {
  const designRoot = await servedCells(
    t,
    `<!doctype html><body><section data-round>${PAGE_CELL('phone', 390, false)}${PAGE_CELL('desktop', 1440, true)}</section>
    <script>setTimeout(() => {
      document.querySelector('[data-width="phone"] [data-sk-frame]').innerHTML =
        '<div data-direction-root><div style="height:120px;background:#36c">Termin buchen</div></div>';
    }, 1300);</script>`,
  );

  const { pictures, unshown, missing } = await cellPicturesOf(
    designRoot,
    'radwerk',
    'pages-termin-buchen',
    ['c'],
    designRoot,
    [
      { name: 'phone', width: 390, height: 844 },
      { name: 'desktop', width: 1440, height: 900 },
    ],
    1000,
  );

  assert.equal(missing, null);
  assert.deepEqual(unshown, []);
  assert.deepEqual(
    pictures.map(({ width }) => width?.name),
    ['phone', 'desktop'],
  );
});

test('a direction the round folds as not chosen is named, not waited on, and the drawn cell still gets its picture', async (t) => {
  const designRoot = await servedCells(
    t,
    `<!doctype html><body><section data-round>${LOADING_CELL('a', 0)}
      <details data-unchosen><summary>b, c nicht gew&auml;hlt</summary></details></section>`,
  );

  const started = Date.now();
  const { pictures, unshown, missing } = await cellPicturesOf(
    designRoot,
    'blog',
    'components-hero',
    ['a', 'b'],
    designRoot,
    [],
    5000,
  );

  assert.equal(missing, null);
  assert.ok(Date.now() - started < 20000, 'the folded direction is not waited on for the 30 s locator timeout');
  assert.deepEqual(
    pictures.map(({ direction }) => direction),
    ['a'],
  );
  assert.deepEqual(unshown, [{ direction: 'b', width: null, reason: 'the direction has no visible drawing' }]);
});

const USER_PREVIEW = (width: string) => `
  <et-direction-cell data-layout-measured data-direction="a" data-width="${width}" style="display:block">
    <div data-sk-frame><p data-cell-loading style="margin:0;width:240px;height:40px">Lädt …</p></div>
  </et-direction-cell>`;

const FOUNDATION_CELL = (attributes: string, board: string, example: string) => `
  <et-direction-cell data-layout-measured data-direction="a" ${attributes} style="display:block">
    ${board}
    <et-foundation-example style="display:block;width:fit-content">${example}</et-foundation-example>
  </et-direction-cell>`;

const ICON_GRID = '<section data-foundation-example data-foundation-icons style="width:400px;height:200px"></section>';

const foundationSketch = (designRoot: string, part: string, product = 'shop') => {
  const sketchDir = join(designRoot, product, 'sketches', part.replace('/', '-'));
  mkdirSync(sketchDir, { recursive: true });
  writeFileSync(join(sketchDir, 'sketch.json'), JSON.stringify({ target: part }));
  return sketchDir;
};

test('radwerk-9 ready names the radius direction that draws nothing', async (t) => {
  const selector = 'et-variant-radwerk-foundations-radius-a';
  const radiusStyle =
    '--et-radius-xs: 2px; --et-radius-sm: 4px; --et-radius-md: 8px; --et-radius-lg: 12px; --et-radius-xl: 16px; --et-radius-full: 9999px;';
  const board = `<div data-sk-frame style="width:fit-content"><div data-direction-root>
    <${selector} style="display:block;${radiusStyle}"></${selector}>
  </div></div>`;
  const designRoot = await servedCells(
    t,
    `<!doctype html><style>et-direction-cell { min-height: 24px }</style>
    <body><section data-round="r1">${FOUNDATION_CELL('', board, '')}</section>`,
  );
  const sketchDir = foundationSketch(designRoot, 'foundations/radius', 'radwerk');
  mkdirSync(join(sketchDir, 'a'));
  writeFileSync(
    join(sketchDir, 'a', 'direction.component.ts'),
    [
      "import { Component } from '@angular/core';",
      "import { ButtonComponent, InputComponent } from '@ethlete/components';",
      '',
      '@Component({',
      `  selector: '${selector}',`,
      '  template: ``,',
      '  imports: [ButtonComponent, InputComponent],',
      '  styles: `',
      `    :host { display: block; ${radiusStyle} }`,
      '  `,',
      '})',
      'export default class DirectionComponent {}',
      '',
      'export const switches = {} as const;',
      '',
    ].join('\n'),
  );

  const { pictures, unshown, missing } = await cellPicturesOf(
    designRoot,
    'radwerk',
    'foundations-radius',
    ['a'],
    designRoot,
    [],
    3000,
  );

  assert.equal(missing, null);
  assert.deepEqual(pictures, []);
  assert.deepEqual(unshown.map(unshownTextOf), [
    'No picture of cell a: this foundation defines values and draws nothing.',
  ]);
});

const sizeOf = (file: string | undefined) => {
  const png = readFileSync(file ?? '');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
};

test('the ready picture of the icon foundation is the icon grid of its nachher cell, not a user preview', async (t) => {
  const hiddenFrame = '<div style="display:none"><div data-sk-frame><div data-direction-root></div></div></div>';
  const designRoot = await servedCells(
    t,
    `<!doctype html><body style="margin:0"><section data-change-ready>
      <et-change-cases><div data-change-slot>
        ${FOUNDATION_CELL('', hiddenFrame, ICON_GRID)}${FOUNDATION_CELL('', hiddenFrame, ICON_GRID)}
      </div></et-change-cases>
      <div data-user-pair>${USER_PREVIEW('components/header')}</div>
    </section>`,
  );
  foundationSketch(designRoot, 'foundations/icons');

  const { pictures, unshown, missing } = await cellPicturesOf(
    designRoot,
    'shop',
    'foundations-icons',
    ['a'],
    designRoot,
    [],
    3000,
  );

  assert.equal(missing, null);
  assert.deepEqual(unshown, []);
  assert.deepEqual(sizeOf(pictures[0]?.file), { width: 400, height: 200 });
});

test('a foundation cell that hides its drawn board and shows its example is pictured without waiting', async (t) => {
  const hiddenBoard =
    '<div style="display:none"><div data-sk-frame><div data-direction-root><div style="width:320px;height:80px"></div></div></div></div>';
  const designRoot = await servedCells(
    t,
    `<!doctype html><body style="margin:0"><section data-round>
      ${FOUNDATION_CELL('', hiddenBoard, '<section data-foundation-example style="width:300px;height:120px"></section>')}
    </section>`,
  );
  foundationSketch(designRoot, 'foundations/typography');

  const { pictures, unshown, missing } = await cellPicturesOf(
    designRoot,
    'shop',
    'foundations-typography',
    ['a'],
    designRoot,
    [],
    3000,
  );

  assert.equal(missing, null);
  assert.deepEqual(unshown, []);
  assert.deepEqual(sizeOf(pictures[0]?.file), { width: 300, height: 120 });
});

test('the ready picture of an unchanged foundation is the board of its nachher cell', async (t) => {
  const board =
    '<div data-sk-frame style="width:fit-content"><div data-direction-root><div style="width:320px;height:80px;background:#36c"></div></div></div>';
  const designRoot = await servedCells(
    t,
    `<!doctype html><body style="margin:0">
      <section data-round>${USER_PREVIEW('components/header')}</section>
      <section data-change-ready><et-change-cases>
        ${FOUNDATION_CELL('data-change-unchanged', board, '<section data-foundation-example style="height:40px"></section>')}
      </et-change-cases></section>`,
  );
  foundationSketch(designRoot, 'foundations/radius');

  const { pictures, unshown, missing } = await cellPicturesOf(
    designRoot,
    'shop',
    'foundations-radius',
    ['a'],
    designRoot,
    [],
    3000,
  );

  assert.equal(missing, null);
  assert.deepEqual(unshown, []);
  assert.deepEqual(sizeOf(pictures[0]?.file), { width: 320, height: 80 });
});

const LOGO_SURFACE = (background: string) => `
  <div style="background:${background};padding:16px" data-board-logo-surface>
    <div data-board-logo-piece>${[16, 128]
      .map(
        (size) =>
          `<figure style="margin:0"><div style="font-size:${size}px;line-height:1">Mark</div><figcaption>LogoMark · ${size}px</figcaption></figure>`,
      )
      .join('')}</div>
  </div>`;

test('the ready pictures of a foundation hold each board section its cell shows, such as the logo cases on each surface', async (t) => {
  const board =
    '<div data-sk-frame style="width:fit-content"><div data-direction-root><div style="width:320px;height:80px;background:#36c"></div></div></div>';
  const designRoot = await servedCells(
    t,
    `<!doctype html><body style="margin:0"><section data-round>
      <et-direction-cell data-layout-measured data-direction="a" style="display:block">
        ${board}
        <et-foundation-board style="display:block">
          <section data-board-logo><h3>Logo</h3>${LOGO_SURFACE('#111')}${LOGO_SURFACE('#fff')}</section>
        </et-foundation-board>
      </et-direction-cell>
    </section>`,
  );
  foundationSketch(designRoot, 'foundations/logo');

  const { pictures, unshown, missing } = await cellPicturesOf(
    designRoot,
    'shop',
    'foundations-logo',
    ['a'],
    designRoot,
    [],
    3000,
  );

  assert.equal(missing, null);
  assert.deepEqual(unshown, []);
  assert.deepEqual(
    pictures.map(({ board }) => board ?? 'drawing'),
    ['drawing', 'Logo'],
  );
  const logo = sizeOf(pictures[1]?.file);
  assert.ok(logo.height > 2 * 128, `the logo board should show both surfaces, got ${logo.height}px`);
});

test('the running Studio is found whatever TMPDIR the asking process has', async (t) => {
  const designRoot = await servedCells(t, CROPPED_CELL);
  const foreign = mkdtempSync(join(tmpdir(), 'foreign-tmpdir-'));
  process.env[tempKey] = foreign;
  t.after(() => {
    process.env[tempKey] = scratch;
    rmSync(foreign, { recursive: true, force: true });
  });

  const { missing, pictures } = await cellPicturesOf(designRoot, 'blog', 'components-callout', ['a']);

  assert.equal(runningStudioOf(designRoot)?.pid, process.pid);
  assert.equal(missing, null);
  assert.equal(pictures.length, 1);
});

test('a project without a running Studio says so instead of skipping the picture', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'cell-picture-none-'));

  const { pictures, missing } = await cellPicturesOf(designRoot, 'blog', 'components-callout', ['a']);

  rmSync(designRoot, { recursive: true, force: true });
  assert.deepEqual(pictures, []);
  assert.match(missing ?? '', /Studio v2 does not run/u);
});

const FAILED_SUB_SKETCH = `<!doctype html><body style="margin:0;display:flex">
<nav style="position:relative;z-index:1;width:340px;height:1000px;flex:none;background:rgb(${SIDEBAR_RED.join(',')})">Seitenleiste</nav>
<section data-round>
  <et-direction-cell data-layout-measured data-direction="a" style="display:block;padding:12px">
    <div data-cell-screen>
      <div data-sk-frame style="width:320px;min-height:200px">
        <p data-direction-failed role="status">Noch kein guter Stand, den Fehler bekommt der Designer.</p>
        <div data-direction-root><div style="height:80px;background:rgb(${DRAWING_BLUE.join(',')})">Weiterschauen</div></div>
      </div>
    </div>
  </et-direction-cell>
</section>`;

test('a sub-sketch cell that fails to render is named instead of pictured silently', async (t) => {
  const designRoot = await servedCells(t, FAILED_SUB_SKETCH);

  const { problems, missing } = await cellPicturesOf(designRoot, 'tomflix', 'pages-continue-watching', ['a']);

  assert.equal(missing, null);
  assert.deepEqual(problems, [
    {
      direction: 'a',
      problem:
        'Studio kann die Zelle a nicht rendern, sie zeigt „Noch kein guter Stand, den Fehler bekommt der Designer.“',
    },
  ]);
});

const SDK_ERROR_CELLS = `<!doctype html><body style="margin:0">
<section data-round>
  <et-direction-cell data-layout-measured data-direction="a" style="display:block;padding:24px">
    <div data-sk-frame style="width:600px"><div data-direction-root><div style="height:90px;background:#36c">Kopf</div></div></div>
  </et-direction-cell>
  <et-direction-cell data-layout-measured data-direction="b" style="display:block;padding:24px">
    <div data-sk-frame style="width:600px"><div data-direction-root>
      <div style="height:90px;background:#c63">Neu erschienen</div><et-carousel></et-carousel>
    </div></div>
  </et-direction-cell>
</section>
<script>
setTimeout(() => {
  const error = new Error('ET3804: [CarouselComponent] <et-carousel> renders its slides from data and a template, and was given neither.');
  error.data = { element: document.querySelector('et-carousel') };
  console.error('ERROR', error);
  setTimeout(() => console.error(error.data), 1);
});
//# sourceURL=http://127.0.0.1/@fs/sdk/node_modules/.vite/deps/@ethlete_components.js
</script>`;

test('an SDK error thrown from SDK code is a problem of the direction whose element it names', async (t) => {
  const designRoot = await servedCells(t, SDK_ERROR_CELLS);

  const { problems, missing } = await cellPicturesOf(designRoot, 'hoerbar', 'pages-home', ['a', 'b']);

  assert.equal(missing, null);
  assert.deepEqual(problems, [
    {
      direction: 'b',
      problem:
        'Browser-Konsole (Fehler): ERROR ET3804: [CarouselComponent] <et-carousel> renders its slides from data and a template, and was given neither.',
    },
  ]);
});

describe('missing-picture diagnostics', { concurrency: 4 }, () => {
  const EMPTY_AFTER_ERROR = `<!doctype html><body style="margin:0">
<section data-round>
  <et-direction-cell data-direction="a" style="display:block;padding:24px">
    <div data-sk-frame style="width:600px"><auftrags-liste></auftrags-liste><div data-direction-root></div></div>
  </et-direction-cell>
</section>
<script>
setTimeout(() => {
  const error = new Error('NG0950: Input is required but no value is available yet. Find more at https://angular.dev/errors/NG0950');
  error.data = { element: document.querySelector('auftrags-liste') };
  console.error('ERROR', error);
});
</script>`;

  test('a cell left empty by a render error names that error in the missing-picture reason', async (t) => {
    const designRoot = await servedCells(t, EMPTY_AFTER_ERROR);

    const { unshown, missing } = await cellPicturesOf(
      designRoot,
      'radwerk',
      'pages-auftraege',
      ['a'],
      designRoot,
      [],
      3000,
    );

    assert.equal(missing, null);
    assert.equal(unshown.length, 1);
    assert.match(unshown[0]?.reason ?? '', /^the cell did not show within 3 s: .*NG0950: Input is required/u);
  });

  const HIDDEN_DRAWING = `<!doctype html><body style="margin:0">
<section data-round>
  <details data-users>
    <summary>Nutzer</summary>
    <et-direction-cell data-direction="a" style="display:block;padding:24px">
      <div data-sk-frame style="width:600px"><div data-direction-root><header>Hörbar</header></div></div>
    </et-direction-cell>
  </details>
</section>`;

  test('a cell whose drawing is hidden names what hides it instead of a bare timeout', async (t) => {
    const designRoot = await servedCells(t, HIDDEN_DRAWING);

    const { unshown } = await cellPicturesOf(designRoot, 'hoerbar', 'components-main-nav', ['a'], designRoot, [], 3000);

    assert.equal(unshown.length, 1);
    assert.match(
      unshown[0]?.reason ?? '',
      /^the direction has no visible drawing after [0-2] s: the cell draws <header>, but it stays invisible at 0 x 0 px, hidden by a closed details$/u,
    );
  });

  test('a view without a cell of the direction says so instead of a bare timeout', async (t) => {
    const designRoot = await servedCells(t, '<!doctype html><body><section data-round></section>');

    const { unshown } = await cellPicturesOf(designRoot, 'hoerbar', 'components-main-nav', ['a'], designRoot, [], 3000);

    assert.equal(
      unshown[0]?.reason,
      'the cell did not show within 3 s: Studio shows no cell of this direction in the view',
    );
  });

  const EMPTY_WITH_FAILURE = `<!doctype html><body style="margin:0">
<section data-round>
  <et-direction-cell data-direction="a" style="display:block;padding:24px">
    <p data-direction-failed role="alert">components/auftrags-liste: Der Input orders ist Pflicht, aber kein Fall liefert einen Wert</p>
    <div data-sk-frame style="width:600px"><div data-direction-root></div></div>
  </et-direction-cell>
</section>`;

  test('a cell that shows a render failure names it in the missing-picture reason', async (t) => {
    const designRoot = await servedCells(t, EMPTY_WITH_FAILURE);

    const { unshown } = await cellPicturesOf(designRoot, 'radwerk', 'pages-auftraege', ['a'], designRoot, [], 3000);

    assert.equal(unshown.length, 1);
    assert.match(
      unshown[0]?.reason ?? '',
      /^the cell shows a load failure after \d+ s: .*Der Input orders ist Pflicht/u,
    );
  });

  const EMPTY_AFTER_FAILED_IMPORT = `<!doctype html><body style="margin:0">
<section data-round>
  <et-direction-cell data-direction="a" style="display:block;padding:24px">
    <p data-direction-failed data-direction-progress>zeichnet a</p>
    <div data-sk-frame style="width:600px"><div data-direction-root></div></div>
  </et-direction-cell>
</section>
<script>
fetch('/.ethlete/design/hoerbar/elements/search-capsule/direction.component.ts');
</script>`;

  test('a cell left empty after a design module failed to load names the failed request', async (t) => {
    const server = createServer((request, reply) => {
      if (request.url?.startsWith('/.ethlete/design/')) {
        reply.writeHead(404).end();

        return;
      }
      reply.setHeader('content-type', 'text/html').end(EMPTY_AFTER_FAILED_IMPORT);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const designRoot = mkdtempSync(join(tmpdir(), 'cell-picture-'));
    t.after(() => {
      server.close();
      forgetStudioUrl(designRoot);
      rmSync(designRoot, { recursive: true, force: true });
    });
    recordStudioUrl(designRoot, server.address());

    const { unshown } = await cellPicturesOf(designRoot, 'hoerbar', 'pages-home', ['a'], designRoot, [], 3000);

    assert.equal(unshown.length, 1);
    assert.match(
      unshown[0]?.reason ?? '',
      /^the cell did not show within 3 s: .*404.*search-capsule\/direction\.component\.ts/u,
    );
  });

  const EMPTY_AFTER_THROWING_MODULE = `<!doctype html><body style="margin:0">
<section data-round>
  <et-direction-cell data-direction="a" style="display:block;padding:24px">
    <p data-direction-failed data-direction-progress>zeichnet a</p>
    <div data-sk-frame style="width:600px"><div data-direction-root></div></div>
  </et-direction-cell>
</section>
<script>
fetch('/api/switches', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    product: 'hoerbar',
    sketch: 'pages-episode',
    direction: 'a',
    failures: ['zeigt statt des Teils einen Fehler: Error: FD1 probe: the module throws at import'],
  }),
});
</script>`;

  test('a cell left empty by a design module that throws at import names the error', async (t) => {
    const designRoot = mkdtempSync(join(tmpdir(), 'cell-picture-'));
    const server = createServer((request, reply) => {
      if (request.url === '/api/switches') {
        let body = '';
        request.on('data', (chunk) => (body += chunk));
        request.on('end', () => {
          const { product, sketch, direction, failures } = JSON.parse(body);
          recordSwitchFailures(designRoot, product, sketch, direction, failures);
          reply.end('{}');
        });

        return;
      }
      reply.setHeader('content-type', 'text/html').end(EMPTY_AFTER_THROWING_MODULE);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    t.after(() => {
      server.close();
      recordSwitchFailures(designRoot, 'hoerbar', 'pages-episode', 'a', []);
      forgetStudioUrl(designRoot);
      rmSync(designRoot, { recursive: true, force: true });
    });
    recordStudioUrl(designRoot, server.address());

    const { unshown } = await cellPicturesOf(designRoot, 'hoerbar', 'pages-episode', ['a'], designRoot, [], 3000);

    assert.equal(unshown.length, 1);
    assert.match(
      unshown[0]?.reason ?? '',
      /^the cell shows a load failure after \d+ s: .*FD1 probe: the module throws at import/u,
    );
    assert.equal(unshown[0]?.cause, true);
  });

  test('the missing-picture line of a cell with a known failure drops the tool-error tail', async (t) => {
    const designRoot = await servedCells(t, EMPTY_WITH_FAILURE);

    const { unshown } = await cellPicturesOf(designRoot, 'radwerk', 'pages-auftraege', ['a'], designRoot, [], 3000);
    const [cell] = unshown;
    assert.ok(cell);
    const text = unshownTextOf(cell);

    assert.match(text, /Der Input orders ist Pflicht/u);
    assert.doesNotMatch(text, /Studio tool error|Studio defect/u);
  });

  test('the missing-picture line of a cell with no known cause keeps the tool-error tail', () => {
    const text = unshownTextOf({ direction: 'a', width: null, reason: 'the cell did not show within 3 s' });

    assert.match(text, /^No picture of cell a: the cell did not show within 3 s\. This is a Studio tool error/u);
  });
});

const TOP_SIDEBAR_ROUND = `<!doctype html><body style="margin:0">
<section data-round>${ALONE_CHECK_CELL(320, 300)}</section>
<nav style="position:fixed;top:0;left:0;z-index:2147483647;width:344px;height:1000px;background:rgb(${SIDEBAR_RED.join(',')})">Seitenleiste</nav>`;

test('a hidden check cell is lifted clear of a sidebar that outranks any z-index', async (t) => {
  const designRoot = await servedCells(t, TOP_SIDEBAR_ROUND);
  const widths = [{ name: 'w320', width: 320, height: 844 }];

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'tomflix',
    'components-x',
    ['a'],
    designRoot,
    widths,
    5000,
  );

  assert.equal(missing, null);
  const pixels = pixelsOfPng(readFileSync(pictures[0]?.file ?? ''));
  assert.equal(holdsColour(pixels, SIDEBAR_RED), false, 'the picture should not show the sidebar');
  assert.equal(holdsColour(pixels, DRAWING_BLUE), true, 'the picture should show the drawing');
});

const SWITCH_CELL = (direction: string, values: string[]) => `
  <et-direction-cell data-layout-measured data-direction="${direction}" style="display:block">
    <div data-switches><div data-switch="neu">
      ${values.map((value, index) => `<button type="button" aria-pressed="${index === 0}" data-value="${value}">${value}</button>`).join('')}
    </div></div>
    <div data-sk-frame style="display:inline-block">
      <div data-direction-root><div data-drawing style="width:200px;height:80px;background:#999">nichts</div></div>
    </div>
  </et-direction-cell>`;

const SWITCH_ROUND = `<!doctype html><body style="margin:0"><section data-round>
  ${SWITCH_CELL('g', ['nichts', 'neu'])}${SWITCH_CELL('h', ['nichts', 'neu', 'neue-folge'])}
</section>
<script>
  const colours = { nichts: '#999', neu: '#c33', 'neue-folge': '#3c3' };
  for (const group of document.querySelectorAll('[data-switch]'))
    for (const button of group.querySelectorAll('button'))
      button.addEventListener('click', () => {
        for (const other of group.querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === button));
        const cell = group.closest('et-direction-cell');
        const drawing = cell.querySelector('[data-drawing]');
        drawing.style.background = colours[button.dataset.value];
        drawing.textContent = button.dataset.value;
      });
</script>`;

const CHECK_SWITCH_ROUND = `<!doctype html><body style="margin:0"><section data-round>
  ${SWITCH_CELL('g', ['nichts', 'neu'])
    .replace('data-direction="g"', 'data-direction="g" data-width="w320" data-width-check')
    .replace(
      'style="display:block"',
      'style="display:block;position:fixed;top:0;left:0;opacity:0;pointer-events:none"',
    )}
</section>
<script>
  for (const button of document.querySelectorAll('[data-switch] button'))
    button.addEventListener('click', () => {
      const drawing = document.querySelector('[data-drawing]');
      drawing.style.background = button.dataset.value === 'neu' ? '#c33' : '#999';
      drawing.textContent = button.dataset.value;
    });
</script>`;

test('a switch of the hidden check cell is clicked through, so its cases are pictured', async (t) => {
  const designRoot = await servedCells(t, CHECK_SWITCH_ROUND);

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'tomflix',
    'components-x',
    ['g'],
    designRoot,
    [{ name: 'w320', width: 320, height: 844 }],
    5000,
  );

  assert.equal(missing, null);
  assert.ok(
    pictures.some(({ switchCase }) => switchCase),
    'the neu case is pictured',
  );
});

test('two directions that differ only in a new switch value get different pictures', async (t) => {
  const designRoot = await servedCells(t, SWITCH_ROUND);

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'tomflix',
    'components-x',
    ['g', 'h'],
    designRoot,
    [],
    5000,
  );

  assert.equal(missing, null);
  assert.deepEqual(
    pictures.map(({ direction, switchCase }) => `${direction} ${switchCase ?? 'default'}`),
    ['g default', 'g neu=neu', 'h default', 'h neu=neu', 'h neu=neue-folge'],
  );
  const hashOf = (direction: string, switchCase?: string) => {
    const picture = pictures.find((entry) => entry.direction === direction && entry.switchCase === switchCase);
    return readFileSync(picture?.file ?? '').toString('base64');
  };
  assert.notEqual(hashOf('h', 'neu=neue-folge'), hashOf('h'));
  assert.notEqual(hashOf('h', 'neu=neu'), hashOf('h'));
  assert.equal(hashOf('g'), hashOf('h'));

  const sheetOf = async (direction: string) => {
    const [sheet] = await contactSheetsOf(
      pictures
        .filter((entry) => entry.direction === direction)
        .map(({ file, switchCase }) => ({ label: switchCase ?? 'default', file })),
      join(scratch, `sheet-${direction}`),
    );
    return { labels: sheet?.labels, png: readFileSync(sheet?.file ?? '').toString('base64') };
  };
  const [g, h] = [await sheetOf('g'), await sheetOf('h')];
  assert.notDeepEqual(g.labels, h.labels);
  assert.notEqual(g.png, h.png);
});

const THUMBNAIL_CELL = (direction: string, picture: number) => `
  <et-direction-cell data-layout-measured data-direction="${direction}" style="display:block">
    <div data-sk-frame style="width:fit-content">
      <div data-direction-root><div style="width:${picture}px;height:60px;background:rgb(${DRAWING_BLUE.join(',')})">Karte</div></div>
    </div>
  </et-direction-cell>`;

const pngWidthOf = (file: string) => readFileSync(file).readUInt32BE(16);

test('cells of a part with no width of its own are all pictured at the case width', async (t) => {
  const designRoot = await servedCells(
    t,
    `<!doctype html><body style="margin:0"><section data-round>${THUMBNAIL_CELL('g', 80)}${THUMBNAIL_CELL('h', 300)}</section>`,
  );

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'tomflix',
    'components-x',
    ['g', 'h'],
    designRoot,
    [],
    5000,
    390,
  );

  assert.equal(missing, null);
  assert.deepEqual(
    pictures.map(({ file }) => pngWidthOf(file)),
    [390, 390],
  );
});

test('the picture of a part shown in its page holds the whole page, also below the phone screen (B1657)', async (t) => {
  const designRoot = await servedCells(
    t,
    `<!doctype html><body style="margin:0"><section data-round>
  <et-direction-cell data-layout-measured data-direction="a" style="display:block">
    <div data-cell-screen style="max-height:844px;overflow-y:auto">
      <div data-sk-frame style="width:390px"><div data-direction-root>
        <div style="height:800px;background:#eee">Kopf</div>
        <div style="height:800px;background:rgb(${DRAWING_BLUE.join(',')})">Serien</div>
      </div></div>
    </div>
  </et-direction-cell>
</section>`,
  );

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'hoerbar',
    'components-series-card',
    ['a'],
    designRoot,
    [],
    5000,
  );

  assert.equal(missing, null);
  const whole = pixelsOfPng(readFileSync(pictures[0]?.file ?? ''));
  assert.equal(whole.height, 1600);
  assert.equal(holdsColour(pixelsWithin(whole, { x: 0, y: 1500, width: 390, height: 50 }), DRAWING_BLUE), true);
});

test('the width-less cell of a component in its page is the one framed at the case width, not the last (B1662)', async (t) => {
  const cellAt = (width: number, colour: readonly number[]) => `
  <et-direction-cell data-layout-measured data-direction="a" style="display:block">
    <div data-sk-frame style="width:${width}px"><div data-direction-root><div style="height:60px;background:rgb(${colour.join(',')})">Karte</div></div></div>
  </et-direction-cell>`;
  const designRoot = await servedCells(
    t,
    `<!doctype html><body style="margin:0"><section data-round>${cellAt(390, DRAWING_BLUE)}${cellAt(900, SIDEBAR_RED)}</section>`,
  );

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'hoerbar',
    'components-series-card',
    ['a'],
    designRoot,
    [],
    5000,
    390,
  );

  assert.equal(missing, null);
  const picture = pixelsOfPng(readFileSync(pictures[0]?.file ?? ''));
  assert.equal(holdsColour(picture, DRAWING_BLUE), true);
  assert.equal(holdsColour(picture, SIDEBAR_RED), false);
});

const RECORD_NAMES = ['Film A', 'Film B', 'Film C', 'Film D', 'Film E', 'Serie A', 'Serie B'];

const RECORD_ROUND = `<!doctype html><body style="margin:0"><section data-round>
  <et-direction-cell data-layout-measured data-direction="g" style="display:block">
    <div data-switches>
      <div data-switch="neu"><button type="button" aria-pressed="true">nichts</button><button type="button" aria-pressed="false">neue-folge</button></div>
      <div data-switch="beispiel">${RECORD_NAMES.map((name, index) => `<button type="button" aria-pressed="${index === 0}">${name}</button>`).join('')}</div>
    </div>
    <div data-sk-frame style="width:fit-content"><div data-direction-root></div></div>
  </et-direction-cell>
</section>
<script>
  const cell = document.querySelector('et-direction-cell');
  const root = cell.querySelector('[data-direction-root]');
  const state = { neu: 'nichts', beispiel: 'Film A' };
  const draw = () => {
    const series = state.beispiel.startsWith('Serie');
    const badge = series && state.neu === 'neue-folge' ? '<u style="display:block;width:120px;height:30px;background:#c33">Neue Folge</u>' : '';
    root.innerHTML = '<div class="card" style="width:200px;height:80px;background:#999">' + (series ? '<i>S1</i>' : '') + badge + '</div>';
  };
  for (const group of cell.querySelectorAll('[data-switch]'))
    for (const button of group.querySelectorAll('button'))
      button.addEventListener('click', () => {
        for (const other of group.querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === button));
        state[group.dataset.switch] = button.textContent;
        draw();
      });
  draw();
</script>`;

test('a switch value lands on a record where it renders, not on the start record where it shows nothing', async (t) => {
  const designRoot = await servedCells(t, RECORD_ROUND);

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'tomflix',
    'components-x',
    ['g'],
    designRoot,
    [],
    5000,
  );

  assert.equal(missing, null);
  const cases = pictures.map(({ switchCase }) => switchCase ?? 'start');
  assert.ok(cases.includes('neu=neue-folge + beispiel=Serie A'), cases.join(' | '));
  const shown = pictures.find(({ switchCase }) => switchCase === 'neu=neue-folge + beispiel=Serie A');
  assert.equal(holdsColour(pixelsOfPng(readFileSync(shown?.file ?? '')), [204, 51, 51]), true);
});

const STATE_ROUND = `<!doctype html><body style="margin:0"><section data-round>
  <et-direction-cell data-layout-measured data-direction="g" style="display:block">
    <div data-switches>
      <div data-switch="interaction">${['rest', 'hover', 'active'].map((name, index) => `<button type="button" aria-pressed="${index === 0}">${name}</button>`).join('')}</div>
    </div>
    <div data-sk-frame style="width:fit-content"><div data-direction-root><div class="card" style="width:200px;height:80px;background:#999">Karte</div></div></div>
  </et-direction-cell>
</section>
<script>
  const card = document.querySelector('.card');
  for (const button of document.querySelectorAll('button'))
    button.addEventListener('click', () => {
      for (const other of document.querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === button));
      if (button.textContent === 'hover') card.setAttribute('data-et-force', 'hover');
      else card.removeAttribute('data-et-force');
    });
</script>`;

test('a state that draws nothing different is a plain case, one whose force never reaches the part is named unforced', async (t) => {
  const designRoot = await servedCells(t, STATE_ROUND);

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'tomflix',
    'components-x',
    ['g'],
    designRoot,
    [],
    5000,
  );

  assert.equal(missing, null);
  assert.deepEqual(
    pictures.map(({ switchCase, unforced }) => `${switchCase ?? 'start'} ${unforced ?? ''}`.trim()),
    ['start', 'interaction=hover', 'interaction=active interaction=active'],
  );
});

const TITLES = ['Alien', 'Barbie', 'Ballerina', 'Up', 'Heat', 'Jaws', 'Rocky', 'Fargo', 'Brazil', 'Memento'];

const SELECT_ROUND = `<!doctype html><body style="margin:0"><section data-round>
  <et-direction-cell data-layout-measured data-direction="g" style="display:block">
    <div data-switches>
      <div data-switch="title"><et-select data-switch-select="title"><div role="combobox" tabindex="0" style="display:inline-block;width:120px;height:24px">Alien</div><button type="button" aria-label="Clear">x</button><div style="display:none"><div role="option" aria-selected="true">Alien</div><div role="option" aria-selected="false">Barbie</div></div></et-select></div>
    </div>
    <div data-sk-frame style="width:fit-content"><div data-direction-root><div class="card" style="width:200px;height:80px">Alien</div></div></div>
  </et-direction-cell>
</section>
<script>
  const titles = ${JSON.stringify(TITLES)};
  const card = document.querySelector('.card');
  const trigger = document.querySelector('[role="combobox"]');
  let selected = 0;
  const close = () => document.querySelector('[data-panel]')?.remove();
  const open = () => {
    const panel = document.createElement('div');
    panel.setAttribute('data-panel', '');
    panel.setAttribute('role', 'listbox');
    panel.style.cssText = 'position:fixed;top:300px;left:10px;background:#fff';
    titles.forEach((title, index) => {
      const option = document.createElement('div');
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(index === selected));
      option.style.cssText = 'height:20px;width:120px';
      option.textContent = title;
      option.addEventListener('click', () => {
        selected = index;
        trigger.textContent = title;
        card.innerHTML = (index % 2 ? '<i>Neu</i>' : '') + title;
        card.style.background = 'hsl(' + index * 30 + ' 70% 50%)';
        close();
      });
      panel.append(option);
    });
    document.body.append(panel);
  };
  trigger.addEventListener('click', () => (document.querySelector('[data-panel]') ? close() : open()));
  document.addEventListener('keydown', (event) => event.key === 'Escape' && close());
</script>`;

test('a switch Studio renders as a select is pictured by picking each value through it', async (t) => {
  const designRoot = await servedCells(t, SELECT_ROUND);

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'tomflix',
    'components-x',
    ['g'],
    designRoot,
    [],
    5000,
  );

  const cases = pictures.map(({ switchCase }) => switchCase ?? 'start');
  assert.deepEqual(cases, ['start', 'title=Barbie']);
  assert.equal(missing, null);
  const [start, barbie] = pictures.map(({ file }) => readFileSync(file).toString('base64'));
  assert.notEqual(barbie, start);
});

const OVERLAID_SELECT_ROUND = `<!doctype html><head><style>.card:hover{background:rgb(255,0,0)!important}</style></head>
<body style="margin:0"><section data-round>
  <et-direction-cell data-layout-measured data-direction="g" style="display:block">
    <div data-switches>
      <div data-switch="title"><et-select data-switch-select="title"><div role="combobox" tabindex="0" style="display:inline-block;width:120px;height:24px">Alien</div><div style="display:none"><div role="option" aria-selected="true">Alien</div><div role="option" aria-selected="false">Barbie</div></div></et-select></div>
    </div>
    <div data-sk-frame style="width:fit-content"><div data-direction-root><div class="card" style="width:200px;height:80px;background:#fff">Alien</div></div></div>
  </et-direction-cell>
</section>
<script>
  const card = document.querySelector('.card');
  const trigger = document.querySelector('[role="combobox"]');
  const close = () => document.querySelector('[data-panel]')?.remove();
  trigger.addEventListener('click', () => {
    if (document.querySelector('[data-panel]')) return close();
    const panel = document.createElement('div');
    panel.setAttribute('data-panel', '');
    panel.setAttribute('role', 'listbox');
    panel.style.cssText = 'position:fixed;top:30px;left:10px;background:#eee';
    ['Alien', 'Barbie'].forEach((title, index) => {
      const option = document.createElement('div');
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(index === 0));
      option.style.cssText = 'height:20px;width:120px';
      option.textContent = title;
      option.addEventListener('click', () => {
        trigger.textContent = title;
        card.textContent = title;
        close();
      });
      panel.append(option);
    });
    document.body.append(panel);
  });
  document.addEventListener('keydown', (event) => event.key === 'Escape' && close());
</script>`;

test('a select value whose option list covers the drawing is pictured without the pointer hovering it', async (t) => {
  const designRoot = await servedCells(t, OVERLAID_SELECT_ROUND);

  const { pictures } = await cellPicturesOf(designRoot, 'tomflix', 'components-x', ['g'], designRoot, [], 5000);

  const barbie = pictures.find(({ switchCase }) => switchCase === 'title=Barbie');
  assert.ok(barbie, 'title=Barbie is pictured');
  const { data } = pixelsOfPng(readFileSync(barbie.file));
  let hovered = 0;
  for (let at = 0; at < data.length; at += 4)
    if (data[at] === 255 && data[at + 1] === 0 && data[at + 2] === 0) hovered++;
  assert.equal(hovered, 0);
});

const virtualRound = (count: number) => `<!doctype html><body style="margin:0"><section data-round>
  <et-direction-cell data-layout-measured data-direction="g" style="display:block">
    <div data-switches>
      <div data-switch="title"><et-select data-switch-select="title"><div role="combobox" tabindex="0" style="display:inline-block;width:120px;height:24px">Title 0</div></et-select></div>
    </div>
    <div data-sk-frame style="width:fit-content"><div data-direction-root><div class="card" style="width:200px;height:80px">Title 0</div></div></div>
  </et-direction-cell>
</section>
<script>
  const count = ${count};
  const rowHeight = 20;
  const card = document.querySelector('.card');
  const trigger = document.querySelector('[role="combobox"]');
  let selected = 0;
  const close = () => document.querySelector('[data-panel]')?.remove();
  const open = () => {
    const panel = document.createElement('div');
    panel.setAttribute('data-panel', '');
    panel.style.cssText = 'position:fixed;top:300px;left:10px;width:140px;height:900px;overflow-y:auto;background:#fff';
    const list = document.createElement('div');
    list.setAttribute('role', 'listbox');
    list.style.cssText = 'position:relative;height:' + count * rowHeight + 'px';
    panel.append(list);
    const render = () => {
      const first = Math.max(0, Math.floor(panel.scrollTop / rowHeight) - 1);
      const last = Math.min(count - 1, Math.ceil((panel.scrollTop + panel.clientHeight) / rowHeight));
      list.replaceChildren();
      for (let index = first; index <= last; index++) {
        const option = document.createElement('div');
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(index === selected));
        option.style.cssText = 'position:absolute;height:20px;width:120px;top:' + index * rowHeight + 'px';
        option.textContent = 'Title ' + index;
        option.addEventListener('click', () => {
          selected = index;
          trigger.textContent = 'Title ' + index;
          card.innerHTML = (index === count - 1 ? '<i>Last</i>' : '') + 'Title ' + index;
          close();
        });
        list.append(option);
      }
    };
    panel.addEventListener('scroll', render);
    document.body.append(panel);
    render();
  };
  trigger.addEventListener('click', () => (document.querySelector('[data-panel]') ? close() : open()));
  document.addEventListener('keydown', (event) => event.key === 'Escape' && close());
</script>`;

describe('large select lists', { concurrency: 2 }, () => {
  test('a virtualized select is walked to its end, so a value past the first window is pictured', async (t) => {
    const designRoot = await servedCells(t, virtualRound(52));

    const { pictures, unshown, missing } = await cellPicturesOf(
      designRoot,
      'tomflix',
      'components-x',
      ['g'],
      designRoot,
      [],
      5000,
    );

    assert.equal(missing, null);
    assert.deepEqual(unshown, []);
    assert.ok(
      pictures.some(({ switchCase }) => switchCase === 'title=Title 51'),
      pictures.map(({ switchCase }) => switchCase ?? 'start').join(', '),
    );
  });

  test('a select list that does not end within the scroll steps is named in unshown, not passed silently', async (t) => {
    const designRoot = await servedCells(t, virtualRound(6000));

    const { unshown, missing } = await cellPicturesOf(
      designRoot,
      'tomflix',
      'components-x',
      ['g'],
      designRoot,
      [],
      5000,
    );

    assert.equal(missing, null);
    assert.equal(unshown.length, 1);
    assert.match(unshown[0]?.reason ?? '', /title list did not end within \d+ scroll steps/u);
  });

  const MANY_TITLES = [...TITLES, ...TITLES.map((title) => `${title} II`)];

  const DISTINCT_TITLES_ROUND = SELECT_ROUND.replace(
    "card.innerHTML = (index % 2 ? '<i>Neu</i>' : '') + title;",
    "card.innerHTML = '<i>'.repeat(index) + title + '</i>'.repeat(index);",
  ).replace(`const titles = ${JSON.stringify(TITLES)};`, `const titles = ${JSON.stringify(MANY_TITLES)};`);

  test('select values whose drawn kind is past the picture limit are named in unshown, not dropped quietly', async (t) => {
    const designRoot = await servedCells(t, DISTINCT_TITLES_ROUND);

    const { pictures, unshown } = await cellPicturesOf(
      designRoot,
      'tomflix',
      'components-x',
      ['g'],
      designRoot,
      [],
      5000,
    );

    const pictured = pictures.filter(({ switchCase }) => switchCase?.startsWith('title=')).length;
    assert.equal(pictured, 4);
    assert.equal(unshown.length, 1);
    const [cell] = unshown;
    assert.ok(cell);
    assert.match(cell.reason, /^15 of 20 title values not pictured: .*Fargo/u);
    assert.doesNotMatch(unshownTextOf(cell), /Studio tool error|Studio defect/u);
  });
});

const HOERBAR_EPISODES = [
  ['nachtschicht-1', 'Nachtschicht', '1', 'Station 4', 'Gehört'],
  ['nachtschicht-2', 'Nachtschicht', '2', 'Zimmer 12', '39 Min.'],
  ['nachtschicht-3', 'Nachtschicht', '3', 'Übergabe', '44 Min.'],
  ['kosmos-kompakt-14', 'Kosmos kompakt', '14', 'Warum Sterne funkeln', '12 Min.'],
  ['kosmos-kompakt-15', 'Kosmos kompakt', '15', 'Der Mond wandert', '14 Min.'],
  ['das-alte-haus-1', 'Das alte Haus', '1', 'Der Schlüssel', '51 Min.'],
  ['das-alte-haus-2', 'Das alte Haus', '2', 'Briefe im Dachboden', '48 Min.'],
  ['kopfsache-31', 'Kopfsache', '31', 'Aufschieben lernen', '27 Min.'],
  ['kopfsache-32', 'Kopfsache', '32', 'Das Gedächtnis lügt', '31 Min.'],
  ['tiefsee-7', 'Tiefsee', '7', 'Leuchten im Dunkeln', '22 Min.'],
];

const HOERBAR_FOLGE_ROUND = SELECT_ROUND.replace(
  "card.innerHTML = (index % 2 ? '<i>Neu</i>' : '') + title;",
  `const [, series] = episodes[index];
        card.innerHTML = '<ol class="flex flex-col pt-2">' + episodes
          .filter((episode) => episode[1] === series)
          .map(([name, , number, heading, meta]) => '<li class="border-b"><span class="' + (name === title ? 'rounded-full bg-accent' : 'rounded-full') + '">' + number + '</span><b>' + heading + '</b><small>' + meta + '</small></li>')
          .join('') + '</ol>';`,
).replace(
  `const titles = ${JSON.stringify(TITLES)};`,
  `const episodes = ${JSON.stringify(HOERBAR_EPISODES)}; const titles = episodes.map(([name]) => name);`,
);

test('every episode of the hoerbar episode page is pictured when the episodes fit the picture limit', async (t) => {
  const designRoot = await servedCells(t, HOERBAR_FOLGE_ROUND);

  const { pictures, unshown, missing } = await cellPicturesOf(
    designRoot,
    'hoerbar',
    'pages-folge',
    ['g'],
    designRoot,
    [],
    5000,
  );

  assert.equal(missing, null);
  assert.deepEqual(unshown, []);
  assert.deepEqual(
    pictures.map(({ switchCase }) => switchCase ?? 'start'),
    ['start', ...HOERBAR_EPISODES.slice(1).map(([name]) => `title=${name}`)],
  );
});

const HOERBAR_AXIS_ROUND = `<!doctype html><body style="margin:0"><section data-round>
  <et-axis-grid style="display:block">
    <et-select data-axis-select="rows"><div role="combobox" tabindex="0" style="display:inline-block;width:120px;height:24px">Breite</div></et-select>
    <div data-round-grid></div>
  </et-axis-grid>
</section>
<script>
  const episodes = ${JSON.stringify(HOERBAR_EPISODES)};
  const choices = ['episode', 'Thema', 'Breite'];
  const trigger = document.querySelector('[role="combobox"]');
  const grid = document.querySelector('[data-round-grid]');
  const drawn = ([name, series]) => '<ol>' + episodes
    .filter((episode) => episode[1] === series)
    .map(([other, , number, heading, meta]) => '<li><span class="' + (other === name ? 'rounded-full bg-accent' : 'rounded-full') + '">' + number + '</span><b>' + heading + '</b><small>' + meta + '</small></li>')
    .join('') + '</ol>';
  const cellOf = (width, episode) => '<et-direction-cell data-layout-measured data-direction="a" data-width="' + width + '" style="display:inline-block;vertical-align:top"><div data-sk-frame style="width:180px"><div data-direction-root><div class="card">' + drawn(episode) + '</div></div></div></et-direction-cell>';
  const show = (choice) => {
    trigger.textContent = choice;
    const columns = choice === 'episode' ? episodes.map(([name]) => name) : choice === 'Thema' ? ['hell', 'dunkel'] : ['phone', 'desktop'];
    const cells = choice === 'episode' ? episodes.map((episode) => cellOf('desktop', episode)) : columns.map((column) => cellOf(choice === 'Breite' ? column : 'desktop', episodes[0]));
    grid.innerHTML = columns.map((column, index) => '<span data-grid-col="' + index + '">' + column + '</span>').join('') + '<div data-grid-row="0">' + cells.join('') + '</div>';
  };
  const close = () => document.querySelector('[data-panel]')?.remove();
  trigger.addEventListener('click', () => {
    if (document.querySelector('[data-panel]')) return close();
    const panel = document.createElement('div');
    panel.setAttribute('data-panel', '');
    panel.style.cssText = 'position:fixed;top:300px;left:10px;background:#fff';
    for (const choice of choices) {
      const option = document.createElement('div');
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(choice === trigger.textContent));
      option.style.cssText = 'height:20px;width:120px';
      option.textContent = choice;
      option.addEventListener('click', () => {
        setTimeout(() => fetch('/api/axes', { method: 'POST', body: JSON.stringify({ rows: choice }) }), 100);
        show(choice);
        close();
      });
      panel.append(option);
    }
    document.body.append(panel);
  });
  document.addEventListener('keydown', (event) => event.key === 'Escape' && close());
  show('Breite');
</script>`;

test('every episode of an episode page drawn as an axis grid is pictured, and its axis pick is never saved', async (t) => {
  const saved: string[] = [];
  const server = createServer((request, reply) => {
    if (request.url?.startsWith('/api/')) saved.push(request.url);
    reply.setHeader('content-type', 'text/html').end(HOERBAR_AXIS_ROUND);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const designRoot = mkdtempSync(join(tmpdir(), 'cell-picture-'));
  t.after(() => {
    server.close();
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
  });
  recordStudioUrl(designRoot, server.address());
  const widths = [
    { name: 'phone', width: 390, height: 844 },
    { name: 'desktop', width: 1440, height: 900 },
  ];

  const { pictures, unshown, missing } = await cellPicturesOf(
    designRoot,
    'hoerbar',
    'pages-folge',
    ['a'],
    designRoot,
    widths,
    5000,
  );

  assert.equal(missing, null);
  assert.deepEqual(unshown, []);
  assert.deepEqual(
    pictures.map(({ switchCase, width }) => `${switchCase ?? 'start'} ${width?.name}`),
    ['start phone', ...HOERBAR_EPISODES.slice(1).map(([name]) => `episode=${name} desktop`), 'start desktop'],
  );
  assert.deepEqual(saved, []);
});

test('a cell Studio cannot render fails the pictures with the cell named, not a quiet gap', async (t) => {
  const server = createServer((request, reply) => {
    if (request.method === 'HEAD') reply.end();
    else request.socket.destroy();
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const designRoot = mkdtempSync(join(tmpdir(), 'cell-picture-'));
  t.after(() => {
    server.close();
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
  });
  recordStudioUrl(designRoot, server.address());

  const { pictures, missing, failed } = await cellPicturesOf(designRoot, 'tomflix', 'components-x', ['g']);

  assert.deepEqual(pictures, []);
  assert.equal(failed, true);
  assert.match(missing ?? '', /could not render the sketch page/u);
});

describe('unchanged users of a part without users', () => {
  test('a ready change whose part has no merged users folds none without waiting for a user pair', async (context) => {
    const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-unchanged-users-'));
    context.after(() => {
      forgetStudioUrl(designRoot);
      rmSync(designRoot, { recursive: true, force: true });
    });
    recordStudioUrl(designRoot, { address: '127.0.0.1', family: 'IPv4', port: 4510 });

    const waited: string[] = [];
    const locatorOf = (selector: string) => ({
      first: () => ({
        waitFor: async () => {
          waited.push(selector);
          if (selector === '[data-user-pair]') throw new Error('Timeout 60000ms exceeded');
        },
      }),
      count: async () => 0,
      all: async () => [],
    });
    const page = {
      goto: async () => undefined,
      locator: locatorOf,
      evaluate: async () => undefined,
    };
    context.mock.method(chromium, 'launch', async () => ({ newPage: async () => page, close: async () => undefined }));

    assert.deepEqual(await unchangedUsersOf(designRoot, 'example', 'foundations-radius'), []);
    assert.deepEqual(waited, ['[data-change-ready]']);
  });
});

describe('unchanged users in parallel lanes', () => {
  const crop = (text: string, { height = 40, color = '#2a6', before = 0 } = {}) =>
    `<et-direction-cell>${before ? `<div style="height:${before}px"></div>` : ''}` +
    `<div data-part-crop style="height:${height}px;width:180px;background:${color};font:14px sans-serif">${text}</div>` +
    `</et-direction-cell>`;

  const pair = (part: string, before: string[], after: string[], layout = 'row') =>
    `<section data-user-pair="${part}" style="display:flex;flex-direction:${layout};gap:20px;padding:16px">` +
    `<div data-pair-before style="display:flex;gap:30px">${before.join('')}</div>` +
    `<div data-pair-after style="display:flex;gap:30px">${after.join('')}</div></section>`;

  const FIXTURE = `<!doctype html><html><head><style>
  html, body { margin: 0; height: 100%; }
  main { height: 100%; overflow: auto; }
  et-direction-cell { display: block; }
</style></head><body><main><p data-change-ready>bereit</p>
${pair('components/same', [crop('Termin'), crop('Termin breit')], [crop('Termin'), crop('Termin breit')])}
${pair('components/changed', [crop('Termin'), crop('Termin')], [crop('Termin'), crop('WhatsApp')])}
${pair('components/tall', [crop('Hoch', { height: 900 })], [crop('Hoch', { height: 900 })], 'column')}
<div style="height:1800px"></div>
${pair('pages/below', [crop('Unten', { color: '#c63' })], [crop('Unten', { color: '#c63' })])}
${pair('pages/below-changed', [crop('Unten', { color: '#c63' })], [crop('Unten', { color: '#c64' })])}
</main></body></html>`;

  const serialCropPixelsOf = async (page: Page, cell: Locator) => {
    const shown = cell.locator('[data-part-crop]');
    if (
      !(await shown.waitFor({ timeout: 30000 }).then(
        () => true,
        () => false,
      ))
    )
      return null;
    await shown.scrollIntoViewIfNeeded();
    await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');

    return pixelsOfPng(await shown.screenshot({ animations: 'disabled', caret: 'hide', timeout: 15000 }));
  };

  const serialUnchangedUsersOf = async (url: string) => {
    const browser = await chromium.launch();
    const users: UserCrops[] = [];
    try {
      const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, locale: 'de-DE' });
      await page.goto(`${url}/#example%2Ffoundations-icons`);
      await page.locator('[data-change-ready]').first().waitFor({ timeout: 60000 });
      await page.evaluate('document.fonts.ready');
      for (const userPair of await page.locator('[data-user-pair]').all()) {
        const part = await userPair.getAttribute('data-user-pair');
        const before = await userPair.locator('[data-pair-before] et-direction-cell').all();
        const after = await userPair.locator('[data-pair-after] et-direction-cell').all();
        if (!part || before.length !== after.length) continue;
        const crops: UserCrops['crops'] = [];
        for (const [index, cell] of before.entries()) {
          const left = await serialCropPixelsOf(page, cell);
          crops.push({ before: left, after: left && (await serialCropPixelsOf(page, after[index] as Locator)) });
        }
        users.push({ part, crops });
      }
    } finally {
      await browser.close();
    }

    return foldedUsersOf(users);
  };

  test('the unchanged users of a ready change are the same with parallel pages and one picture per pair as with the serial crop per cell', async (context) => {
    const server = createServer((_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(FIXTURE));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-unchanged-lanes-'));
    context.after(() => {
      forgetStudioUrl(designRoot);
      rmSync(designRoot, { recursive: true, force: true });
      server.close();
    });
    recordStudioUrl(designRoot, server.address() as AddressInfo);
    const url = runningStudioOf(designRoot)?.url ?? '';

    const serial = await serialUnchangedUsersOf(url);
    const folded = await unchangedUsersOf(designRoot, 'example', 'foundations-icons');

    assert.deepEqual(serial, ['components/same', 'components/tall', 'pages/below']);
    assert.deepEqual(folded, serial);
  });

  const spacer = (height: number) => `<div style="height:${height}px"></div>`;

  const REAL_GEOMETRY = `<!doctype html><html><head><style>
  html, body { margin: 0; height: 100%; }
  main { height: 100%; overflow: auto; }
  et-direction-cell { display: block; }
</style></head><body><main><p data-change-ready style="margin:0;height:1px"></p>
${spacer(1204)}
${['map-consent', 'map-changed', 'far-consent', 'far-changed']
  .map((name) => {
    const far = name.startsWith('far');
    const color = (side: 'before' | 'after') => (name.endsWith('changed') && side === 'after' ? '#c63' : '#2a6');
    const cell = (side: 'before' | 'after') =>
      `<div data-pair-${side}>${crop('', { height: 316.88, color: color(side) })}</div>`;

    return (
      `<section data-user-pair="components/${name}">` +
      `${cell('before')}${spacer(far ? 1800 : 161.7)}${cell('after')}</section>${spacer(40)}`
    );
  })
  .join('')}
</main></body></html>`;

  test('a pair whose crops sit at fractional offsets with the same CSS size is unchanged, a changed one stays changed', async (context) => {
    const server = createServer((_, response) =>
      response.writeHead(200, { 'content-type': 'text/html' }).end(REAL_GEOMETRY),
    );
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-unchanged-round-'));
    context.after(() => {
      forgetStudioUrl(designRoot);
      rmSync(designRoot, { recursive: true, force: true });
      server.close();
    });
    recordStudioUrl(designRoot, server.address() as AddressInfo);

    const folded = await unchangedUsersOf(designRoot, 'example', 'foundations-icons');

    assert.deepEqual([...(folded ?? [])].sort(), ['components/far-consent', 'components/map-consent']);
  });
});

describe('renderedOrFailed', () => {
  const never = {
    waitFor: ({ timeout }: { timeout?: number } = {}) => new Promise<void>((_, fail) => setTimeout(fail, timeout)),
  };

  test('a cell that reports a load failure stops waiting after the grace, not the full timeout', async () => {
    const started = Date.now();
    const shows = await renderedOrFailed(never, async () => true, 60_000, 200);

    assert.equal(shows, false);
    assert.ok(Date.now() - started < 3000, `waited ${Date.now() - started} ms`);
  });

  test('a cell that renders within the grace after a failure counts as shown', async () => {
    const at = Date.now() + 1500;
    const later = {
      waitFor: ({ timeout = 0 }: { timeout?: number } = {}) =>
        new Promise<void>((done, fail) =>
          Date.now() + timeout >= at ? setTimeout(done, at - Date.now()) : setTimeout(fail, timeout),
        ),
    };

    assert.equal(await renderedOrFailed(later, async () => true, 60_000, 2000), true);
  });

  test('a cell whose drawing stays invisible stops waiting after the invisible grace, not the full timeout', async () => {
    const started = Date.now();
    const shows = await renderedOrFailed(
      never,
      async () => false,
      60_000,
      5000,
      async () => true,
      200,
    );

    assert.equal(shows, false);
    assert.ok(Date.now() - started < 3000, `waited ${Date.now() - started} ms`);
  });

  test('a cell without a failure waits for the full timeout', async () => {
    const started = Date.now();

    assert.equal(await renderedOrFailed(never, async () => false, 1500, 100), false);
    assert.ok(Date.now() - started >= 1400);
  });
});
