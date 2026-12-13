import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import {
  contactSheetsOf,
  MIN_SCALE,
  SHEET_SIZE,
  sheetHtmlOf,
  sheetLayoutsOf,
  sheetPicturesOf,
  type SheetItem,
} from './contact-sheet.mts';

const WIDTHS = [
  { name: 'desktop', width: 1440, height: 2600 },
  { name: 'tablet', width: 1024, height: 2900 },
  { name: 'phone', width: 390, height: 4200 },
];

test('ready of a page with twelve pictures puts all of them on sheets the agent can read at half size or more', () => {
  const sizes = ['a', 'b', 'c', 'd'].flatMap((direction) =>
    WIDTHS.map(({ name, width, height }) => ({ label: `${direction} ${name} ${width}`, width, height })),
  );

  const sheets = sheetLayoutsOf(sizes);
  const items = sheets.flatMap((sheet) => sheet.items);

  assert.deepEqual(
    [...new Set(items.map((item) => item.picture))].sort((x, y) => x - y),
    [...sizes.keys()],
  );
  for (const sheet of sheets) assert.ok(sheet.width <= SHEET_SIZE && sheet.height <= SHEET_SIZE, `${sheet.width}`);
  for (const item of items) assert.ok(item.scale >= MIN_SCALE, item.label);
  for (const [index, size] of sizes.entries()) {
    const shown = items.filter((item) => item.picture === index).reduce((sum, item) => sum + item.height, 0);
    assert.ok(Math.abs(shown - size.height * (items.find((item) => item.picture === index)?.scale ?? 0)) <= 2);
  }
});

test('a contact sheet shows each picture at its place with its label', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'contact-sheet-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  for (const colour of ['red', 'blue']) {
    await page.setContent(`<body style="margin:0;background:${colour}"></body>`);
    await page.screenshot({ path: join(folder, `${colour}.png`) });
  }
  await browser.close();

  const sheets = await contactSheetsOf(
    ['red', 'blue'].map((colour) => ({ label: `cell ${colour}`, file: join(folder, `${colour}.png`) })),
    join(folder, 'blog-hero'),
  );

  assert.deepEqual(
    sheets.map(({ file, labels }) => ({ file, labels })),
    [{ file: join(folder, 'blog-hero-sheet-1.png'), labels: ['cell red', 'cell blue'] }],
  );
  const png = readFileSync(sheets[0]?.file ?? '');
  assert.ok(png.readUInt32BE(16) >= 800 && png.readUInt32BE(20) >= 300);
});

test('each cell of a contact sheet shows its own picture, sampled one pixel per cell', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'contact-sheet-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const colours = { red: [255, 0, 0], blue: [0, 0, 255], lime: [0, 255, 0] };
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  for (const colour of Object.keys(colours)) {
    await page.setContent(`<body style="margin:0;background:${colour}"></body>`);
    await page.screenshot({ path: join(folder, `${colour}.png`) });
  }

  const sheets = await contactSheetsOf(
    Object.keys(colours).map((colour) => ({ label: colour, file: join(folder, `${colour}.png`) })),
    join(folder, 'blog-hero'),
  );
  const [layout] = sheetLayoutsOf(Object.keys(colours).map((label) => ({ label, width: 400, height: 300 })));
  const points = (layout?.items ?? []).map((item) => ({
    x: Math.round(item.x + item.width / 2),
    y: Math.round(item.y + item.height),
  }));
  const url = `data:image/png;base64,${readFileSync(sheets[0]?.file ?? '').toString('base64')}`;
  await page.setContent(`<body><script type="module">
    const image = new Image();
    image.src = ${JSON.stringify(url)};
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const points = ${JSON.stringify(points)};
    document.body.dataset.sampled = JSON.stringify(points.map(({ x, y }) => [...context.getImageData(x, y, 1, 1).data].slice(0, 3)));
  </script></body>`);
  const sampled = await page.locator('body[data-sampled]').getAttribute('data-sampled');

  assert.equal(sheets.length, 1);
  assert.deepEqual(JSON.parse(sampled ?? '[]'), Object.values(colours));
});

test('the phone cell of the product-a leistungen page, 390 x 7775, fits on one sheet at half size or more', () => {
  const sheets = sheetLayoutsOf([{ label: 'a phone 390', width: 390, height: 7775 }]);

  assert.equal(sheets.length, 1);
  for (const item of sheets.flatMap((sheet) => sheet.items)) assert.ok(item.scale >= MIN_SCALE, item.label);
});

test('the tomflix logo board, 427 x 3144, splits into strips of equal height instead of leaving a near-empty tail', () => {
  const strips = sheetLayoutsOf([{ label: 'a Logo', width: 427, height: 3144 }]).flatMap((sheet) => sheet.items);

  assert.deepEqual(
    strips.map(({ label }) => label),
    ['a Logo (1/2)', 'a Logo (2/2)'],
  );
  for (const strip of strips) assert.ok(strip.height >= SHEET_SIZE / 3, `${strip.label} is ${strip.height}px high`);
  const [first, second] = strips;
  assert.equal(second?.sourceTop, Math.round((first?.height ?? 0) / (first?.scale ?? 1)));
});

test('a second ready of a page where only direction c changed puts only c on a sheet', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'contact-sheet-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 600 } });
  const draw = async (direction: string, heading: string) => {
    await page.setContent(`<body style="margin:0"><h1>${heading}</h1></body>`);
    await page.screenshot({ path: join(folder, `${direction}.png`) });
  };
  const pictures = ['a', 'b', 'c'].map((direction) => ({
    label: `${direction} phone 390`,
    file: join(folder, `${direction}.png`),
  }));
  const prefix = join(folder, 'product-a-pages-leistungen');
  for (const direction of ['a', 'b', 'c']) await draw(direction, `Leistungen ${direction}`);

  const first = await contactSheetsOf(pictures, prefix);
  await draw('c', 'Leistungen c in Kiel');
  const second = await contactSheetsOf(pictures, prefix);

  assert.deepEqual(
    first.flatMap((sheet) => sheet.labels),
    ['a phone 390', 'b phone 390', 'c phone 390'],
  );
  assert.deepEqual(
    second.flatMap((sheet) => sheet.labels),
    ['c phone 390'],
  );
});

const CELL = { width: 390, height: 420 };
const directionSizes = (group: string, captions: string[]) =>
  captions.map((caption) => ({ label: `${group} ${caption}`, group, caption, ...CELL }));

test('each direction of a sheet gets its own block under a header with its letter', () => {
  const sizes = [
    ...directionSizes('g', ['start', 'neu=neu', 'neu=neue-folge']),
    ...directionSizes('h', ['start', 'neu=neu']),
    ...directionSizes('i', ['start']),
  ];

  const [sheet, ...more] = sheetLayoutsOf(sizes);

  assert.equal(more.length, 0);
  assert.deepEqual(
    sheet?.headers.map(({ label }) => label),
    ['g', 'h', 'i'],
  );
  const rowsOf = (group: string) =>
    new Set(sheet?.items.filter((item) => sizes[item.picture]?.group === group).map((item) => item.y));
  const [g, h, i] = [rowsOf('g'), rowsOf('h'), rowsOf('i')];
  for (const [first, second] of [
    [g, h],
    [h, i],
  ] as const)
    assert.equal(
      [...first].some((y) => second.has(y)),
      false,
    );
  for (const header of sheet?.headers ?? []) {
    const items: SheetItem[] = sheet?.items.filter((item) => sizes[item.picture]?.group === header.label) ?? [];
    assert.ok(
      items.every((item) => item.y > header.y),
      header.label,
    );
  }
});

test('the picture cells of a sheet never overlap one another', () => {
  const sizes = [...directionSizes('g', ['a', 'b', 'c', 'd']), ...directionSizes('h', ['a', 'b'])];

  const items = sheetLayoutsOf(sizes).flatMap((sheet) => sheet.items.map((item) => ({ sheet, ...item })));

  for (const [index, one] of items.entries())
    for (const other of items.slice(index + 1)) {
      if (one.sheet !== other.sheet) continue;
      const apart =
        one.x + one.width <= other.x ||
        other.x + other.width <= one.x ||
        one.y + one.height <= other.y ||
        other.y + other.height <= one.y;
      assert.ok(apart, `${one.label} / ${other.label}`);
    }
});

test('a caption that is wider than its picture wraps inside the picture instead of running over its neighbour', async (t) => {
  const sizes = [
    {
      label: 'g long',
      caption: 'zustand=ein-sehr-langer-wert, beispiel=Noch ein langer Name',
      width: 100,
      height: 100,
    },
    { label: 'g next', caption: 'next', width: 100, height: 100 },
  ];
  const [sheet] = sheetLayoutsOf(sizes);
  const html = sheetHtmlOf(
    sheet ?? { width: 0, height: 0, items: [], headers: [] },
    sizes.map(({ width, height }) => ({ url: '', width, height })),
  );
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  await page.setContent(html);

  const overflowing = await page.$$eval(
    '[data-caption]',
    (captions) => captions.filter((caption) => caption.scrollWidth > caption.clientWidth).length,
  );

  assert.equal(overflowing, 0);
});

test('a case picture equal to the start picture is left off the sheet and named in the start caption', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'contact-sheet-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 200, height: 100 } });
  const draw = async (name: string, colour: string) => {
    await page.setContent(`<body style="margin:0;background:${colour}"></body>`);
    await page.screenshot({ path: join(folder, `${name}.png`) });

    return join(folder, `${name}.png`);
  };
  const [start, hover, active, focus, other] = [
    await draw('start', '#999'),
    await draw('hover', '#999'),
    await draw('active', '#999'),
    await draw('focus', '#c33'),
    await draw('b-start', '#999'),
  ];
  const picture = (group: string, file: string, switchCase?: string) => ({
    label: `${group}${switchCase ? ` ${switchCase}` : ''}`,
    group,
    scope: '',
    switchCase,
    caption: switchCase ?? 'start',
    file,
  });

  const { pictures } = sheetPicturesOf([
    picture('a', start),
    picture('a', hover, 'interaction=hover'),
    picture('a', focus, 'interaction=focus-visible'),
    picture('a', active, 'interaction=active'),
    picture('b', other),
    picture('b', hover, 'interaction=hover'),
  ]);

  assert.deepEqual(
    pictures.map(({ label, caption }) => [label, caption]),
    [
      ['a', 'start (= interaction=hover, active)'],
      ['a interaction=focus-visible', 'interaction=focus-visible'],
      ['b', 'start (= interaction=hover)'],
    ],
  );
});
