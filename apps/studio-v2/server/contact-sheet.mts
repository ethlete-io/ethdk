import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export const SHEET_SIZE = 1600;
export const MIN_SCALE = 0.5;
const GAP = 16;
const LABEL = 28;
const COLUMN = 760;

export type SheetPicture = { label: string; file: string };
type Size = { label: string; width: number; height: number };
export type SheetItem = {
  picture: number;
  label: string;
  scale: number;
  sourceTop: number;
  x: number;
  y: number;
  width: number;
  height: number;
};
export type SheetLayout = { width: number; height: number; items: SheetItem[] };
export type ContactSheet = { file: string; labels: string[] };

/**
 * Packs pictures into sheets of at most `SHEET_SIZE` px a side, each picture at `MIN_SCALE` or more. A picture taller
 * than a sheet shrinks towards that scale, and what still does not fit is cut into strips laid out next to each other.
 */
export const sheetLayoutsOf = (sizes: Size[]): SheetLayout[] => {
  const tallest = SHEET_SIZE - 2 * GAP - LABEL;
  const strips = sizes.flatMap((size, picture) => {
    const fits = Math.min(1, Math.max(MIN_SCALE, COLUMN / size.width));
    const scale = Math.max(MIN_SCALE, Math.min(fits, tallest / size.height));
    const width = Math.round(size.width * scale);
    const height = Math.round(size.height * scale);
    const count = Math.ceil(height / tallest);

    return Array.from({ length: count }, (_, index) => ({
      picture,
      label: count > 1 ? `${size.label} (${index + 1}/${count})` : size.label,
      scale,
      sourceTop: Math.round((index * tallest) / scale),
      width,
      height: Math.min(tallest, height - index * tallest),
    }));
  });

  const sheets: SheetLayout[] = [];
  let sheet: SheetLayout = { width: 0, height: 0, items: [] };
  let x = GAP;
  let y = GAP;
  let row = 0;
  for (const strip of strips) {
    if (x > GAP && x + strip.width + GAP > SHEET_SIZE) {
      x = GAP;
      y += row + GAP;
      row = 0;
    }
    if (y > GAP && y + LABEL + strip.height + GAP > SHEET_SIZE) {
      sheets.push(sheet);
      sheet = { width: 0, height: 0, items: [] };
      x = GAP;
      y = GAP;
      row = 0;
    }
    sheet.items.push({ ...strip, x, y });
    sheet.width = Math.max(sheet.width, x + strip.width + GAP);
    sheet.height = Math.max(sheet.height, y + LABEL + strip.height + GAP);
    x += strip.width + GAP;
    row = Math.max(row, LABEL + strip.height);
  }
  if (sheet.items.length) sheets.push(sheet);

  return sheets;
};

export const shownFileOf = (prefix: string) => `${prefix}-shown.json`;

const pngSizeOf = (png: Buffer) => ({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) });

const sheetHtmlOf = (layout: SheetLayout, pictures: { url: string; width: number; height: number }[]) => {
  const items = layout.items.map((item) => {
    const picture = pictures[item.picture];
    if (!picture) return '';
    const label = item.label.replace(/[&<>]/gu, (sign) => `&#${sign.charCodeAt(0)};`);

    return (
      `<div style="position:absolute;left:${item.x}px;top:${item.y}px;width:${item.width}px">` +
      `<div style="height:${LABEL}px;font:600 16px/24px sans-serif;color:#111;white-space:nowrap">${label}</div>` +
      `<div style="width:${item.width}px;height:${item.height}px;overflow:hidden;outline:1px solid #999">` +
      `<img src="${picture.url}" style="display:block;width:${picture.width * item.scale}px;` +
      `margin-top:${-item.sourceTop * item.scale}px"></div></div>`
    );
  });

  return `<!doctype html><body style="margin:0;background:#fff;position:relative">${items.join('')}</body>`;
};

/**
 * Renders the pictures as contact sheets (see `sheetLayoutsOf`) and saves sheet n as `<prefix>-sheet-<n>.png`.
 * `labels` names the pictures each sheet shows. A picture whose label and pixels match one an earlier call for the same
 * prefix put on a sheet gets none; delete `shownFileOf(prefix)` when those sheets were never shown.
 */
export const contactSheetsOf = async (allPictures: SheetPicture[], prefix: string): Promise<ContactSheet[]> => {
  const shownFile = shownFileOf(prefix);
  const shown: Record<string, string> = existsSync(shownFile) ? JSON.parse(readFileSync(shownFile, 'utf8')) : {};
  const hashes = new Map(
    allPictures.map(({ label, file }) => [label, createHash('sha256').update(readFileSync(file)).digest('hex')]),
  );
  const pictures = allPictures.filter(({ label }) => shown[label] !== hashes.get(label));
  if (!pictures.length) return [];

  const loaded = pictures.map(({ file }) => {
    const png = readFileSync(file);

    return { url: `data:image/png;base64,${png.toString('base64')}`, ...pngSizeOf(png) };
  });
  const layouts = sheetLayoutsOf(
    pictures.map(({ label }, index) => ({
      label,
      width: loaded[index]?.width ?? 0,
      height: loaded[index]?.height ?? 0,
    })),
  );
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const sheets: ContactSheet[] = [];

  try {
    const page = await browser.newPage({ viewport: { width: SHEET_SIZE, height: SHEET_SIZE } });
    for (const [index, layout] of layouts.entries()) {
      await page.setViewportSize({ width: layout.width, height: layout.height });
      await page.setContent(sheetHtmlOf(layout, loaded));
      const file = `${prefix}-sheet-${index + 1}.png`;
      await page.screenshot({ path: file, clip: { x: 0, y: 0, width: layout.width, height: layout.height } });
      sheets.push({ file, labels: [...new Set(layout.items.map((item) => pictures[item.picture]?.label ?? ''))] });
    }
  } finally {
    await browser.close();
  }
  writeFileSync(shownFile, JSON.stringify({ ...shown, ...Object.fromEntries(hashes) }));

  return sheets;
};
