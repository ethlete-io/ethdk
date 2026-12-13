import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export const SHEET_SIZE = 1600;
export const MIN_SCALE = 0.5;
const GAP = 16;
const LABEL = 40;
const HEADER = 32;
const COLUMN = 760;

export type SheetPicture = { label: string; file: string; group?: string; caption?: string };
type Size = { label: string; width: number; height: number; group?: string; caption?: string };
export type SheetHeader = { label: string; x: number; y: number };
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
export type SheetLayout = { width: number; height: number; items: SheetItem[]; headers: SheetHeader[] };
export type ContactSheet = { file: string; labels: string[] };

/**
 * Packs pictures into sheets of at most `SHEET_SIZE` px a side, each picture at `MIN_SCALE` or more. A picture taller
 * than a sheet shrinks towards that scale, and what still does not fit is cut into strips of equal height laid out next
 * to each other.
 * Pictures of one `group` share rows under a header of their own, and a group never shares a row with another.
 */
export const sheetLayoutsOf = (sizes: Size[]): SheetLayout[] => {
  const tallest = SHEET_SIZE - 2 * GAP - LABEL;
  const strips = sizes.flatMap((size, picture) => {
    const fits = Math.min(1, Math.max(MIN_SCALE, COLUMN / size.width));
    const scale = Math.max(MIN_SCALE, Math.min(fits, tallest / size.height));
    const width = Math.round(size.width * scale);
    const height = Math.round(size.height * scale);
    const count = Math.ceil(height / tallest);
    const stripHeight = Math.ceil(height / count);

    return Array.from({ length: count }, (_, index) => ({
      picture,
      group: size.group,
      label: count > 1 ? `${size.caption ?? size.label} (${index + 1}/${count})` : (size.caption ?? size.label),
      scale,
      sourceTop: Math.round((index * stripHeight) / scale),
      width,
      height: Math.min(stripHeight, height - index * stripHeight),
    }));
  });

  const sheets: SheetLayout[] = [];
  const emptySheet = (): SheetLayout => ({ width: 0, height: 0, items: [], headers: [] });
  let sheet = emptySheet();
  let x = GAP;
  let y = GAP;
  let row = 0;
  let group: string | undefined;
  for (const { group: stripGroup, ...strip } of strips) {
    const opensGroup = stripGroup !== group;
    if ((x > GAP && x + strip.width + GAP > SHEET_SIZE) || (opensGroup && x > GAP)) {
      x = GAP;
      y += row + GAP;
      row = 0;
    }
    let header = opensGroup && stripGroup !== undefined ? HEADER : 0;
    if (y > GAP && y + header + LABEL + strip.height + GAP > SHEET_SIZE) {
      sheets.push(sheet);
      sheet = emptySheet();
      x = GAP;
      y = GAP;
      row = 0;
      header = stripGroup !== undefined ? HEADER : 0;
    }
    if (header) {
      sheet.headers.push({ label: stripGroup ?? '', x: GAP, y });
      y += header;
    }
    group = stripGroup;
    sheet.items.push({ ...strip, x, y });
    sheet.width = Math.max(sheet.width, x + strip.width + GAP);
    sheet.height = Math.max(sheet.height, y + LABEL + strip.height + GAP);
    x += strip.width + GAP;
    row = Math.max(row, LABEL + strip.height);
  }
  if (sheet.items.length) sheets.push(sheet);

  return sheets;
};

export type CaseSheetPicture = SheetPicture & { scope: string; switchCase?: string; keep?: boolean };

const twinNamesOf = (names: string[]) => {
  const byKey = new Map<string, string[]>();
  for (const name of names) {
    const at = name.includes(' + ') ? -1 : name.indexOf('=');
    const key = at < 0 ? name : name.slice(0, at);
    byKey.set(key, [...(byKey.get(key) ?? []), at < 0 ? '' : name.slice(at + 1)]);
  }

  return [...byKey].map(([key, values]) => (values[0] === '' ? key : `${key}=${values.join(', ')}`)).join('; ');
};

/**
 * Leaves out each case picture that is pixel-identical to the start picture of its direction and scope (`keep` pictures
 * stay), and names its case in the start caption: `start (= interaction=hover, active)`. The sheet then shows differences.
 */
export const sheetPicturesOf = (pictures: CaseSheetPicture[]): { pictures: SheetPicture[]; twins: string[] } => {
  const hashOf = ({ file }: SheetPicture) => createHash('sha256').update(readFileSync(file)).digest('hex');
  const starts = pictures.filter(({ switchCase }) => !switchCase);
  const twinsOf = new Map<CaseSheetPicture, string[]>();
  const twins: string[] = [];
  const shown = pictures.filter((picture) => {
    if (!picture.switchCase || picture.keep) return true;
    const start = starts.find(({ group, scope }) => group === picture.group && scope === picture.scope);
    if (!start || hashOf(start) !== hashOf(picture)) return true;
    twinsOf.set(start, [...(twinsOf.get(start) ?? []), picture.switchCase]);
    twins.push(picture.label);

    return false;
  });

  return {
    pictures: shown.map((entry) => {
      const picture: SheetPicture = {
        label: entry.label,
        file: entry.file,
        group: entry.group,
        caption: entry.caption,
      };
      const named = twinsOf.get(entry);

      return named ? { ...picture, caption: `${picture.caption ?? picture.label} (= ${twinNamesOf(named)})` } : picture;
    }),
    twins,
  };
};

export const shownFileOf = (prefix: string) => `${prefix}-shown.json`;

const pngSizeOf = (png: Buffer) => ({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) });

const escapedOf = (text: string) => text.replace(/[&<>]/gu, (sign) => `&#${sign.charCodeAt(0)};`);

export const sheetHtmlOf = (layout: SheetLayout, pictures: { url: string; width: number; height: number }[]) => {
  const headers = layout.headers.map(
    ({ label, x, y }) =>
      `<div style="position:absolute;left:${x}px;top:${y}px;height:${HEADER}px;font:700 22px/28px sans-serif;` +
      `color:#111;white-space:nowrap">${escapedOf(label)}</div>`,
  );
  const items = layout.items.map((item) => {
    const picture = pictures[item.picture];
    if (!picture) return '';
    const label = escapedOf(item.label);

    return (
      `<div style="position:absolute;left:${item.x}px;top:${item.y}px;width:${item.width}px">` +
      `<div data-caption style="height:${LABEL}px;overflow:hidden;font:600 14px/18px sans-serif;color:#111;overflow-wrap:anywhere;` +
      `display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2">${label}</div>` +
      `<div style="width:${item.width}px;height:${item.height}px;overflow:hidden;outline:1px solid #999">` +
      `<img src="${picture.url}" style="display:block;width:${picture.width * item.scale}px;` +
      `margin-top:${-item.sourceTop * item.scale}px"></div></div>`
    );
  });

  return `<!doctype html><body style="margin:0;background:#fff;position:relative">${headers.join('')}${items.join('')}</body>`;
};

/**
 * Renders the pictures as contact sheets (see `sheetLayoutsOf`) and saves sheet n as `<prefix>-sheet-<n>.png`.
 * `labels` names the pictures each sheet shows; a picture's `caption` (default its label) is the short text above it,
 * and pictures with one `group` sit under a header of that name. A picture whose label and pixels match one an earlier call for the same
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
    pictures.map(({ label, group, caption }, index) => ({
      label,
      group,
      caption,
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
