import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { contactSheetsOf, MIN_SCALE, SHEET_SIZE, sheetLayoutsOf } from './contact-sheet.mts';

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
