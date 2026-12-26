// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { Direction } from './studio-state';
import { cleanSvgOf } from './clean-svg.ts';

export type OwnLogo = { name: string; bytes: Uint8Array; colors: Direction['colors'] };

const MAX_BYTES = 1_000_000;
const TOO_LARGE = 'Die Datei ist zu groß, höchstens 1 MB.';
const MAX_SIDE_PX = 8000;
const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const NO_SIZE = 'Die SVG-Datei nennt keine Größe (viewBox).';
export const UNREADABLE_LOGO = 'Die Datei ist beschädigt oder kein Bild.';

const isPng = (bytes: Uint8Array) => PNG_START.every((byte, index) => bytes[index] === byte);

const pngSizeOf = (bytes: Uint8Array) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const typeAt = (at: number) => String.fromCharCode(...bytes.subarray(at + 4, at + 8));
  if (bytes.length < 33 || typeAt(8) !== 'IHDR') return null;
  let at = 8;
  while (at + 12 <= bytes.length && typeAt(at) !== 'IEND') at += 12 + view.getUint32(at);
  const [width, height] = [view.getUint32(16), view.getUint32(20)];

  return at + 12 <= bytes.length && width && height ? { width, height } : null;
};

const sizedRootOf = (attributes: [string, string][]): [string, string][] => {
  const valueOf = (name: string) => attributes.find(([key]) => key === name)?.[1] ?? '';
  const box = valueOf('viewBox')
    .trim()
    .split(/[\s,]+/u)
    .map(Number);
  if (box.length === 4 && box.every(Number.isFinite) && box.slice(2).every((side) => side > 0)) return attributes;
  const [width, height] = ['width', 'height'].map((name) =>
    Number(/^\s*(\d*\.?\d+)(?:px)?\s*$/u.exec(valueOf(name))?.[1]),
  );
  if (!width || !height) throw new Error(NO_SIZE);

  return [['viewBox', `0 0 ${width} ${height}`], ...attributes.filter(([key]) => key !== 'viewBox')];
};

const svgOf = (bytes: Uint8Array) => {
  try {
    return cleanSvgOf(new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim(), sizedRootOf);
  } catch (error) {
    throw error instanceof Error && error.message === NO_SIZE ? error : new Error(UNREADABLE_LOGO);
  }
};

const base64Of = (bytes: Uint8Array) => {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 8192) binary += String.fromCharCode(...bytes.subarray(at, at + 8192));

  return btoa(binary);
};

/** Throws the sentence for the person when a file of `size` bytes is too large for a logo. */
export const checkLogoSize = (size: number) => {
  if (size > MAX_BYTES) throw new Error(TOO_LARGE);
};

/** The SVG that shows the logo file `bytes` of the person: a cleaned SVG with a viewBox, a PNG inside of one. Throws the sentence for the person when Studio cannot take the file. */
export const ownLogoSvgOf = (bytes: Uint8Array): { svg: string; type: 'svg' | 'png' } => {
  checkLogoSize(bytes.length);
  if (!isPng(bytes)) {
    if (
      bytes[0] === 0xff ||
      bytes.subarray(0, 4).join() === '71,73,70,56' ||
      bytes.subarray(0, 4).join() === '82,73,70,70'
    )
      throw new Error('Nur SVG und PNG sind möglich.');

    return { svg: svgOf(bytes), type: 'svg' };
  }
  const size = pngSizeOf(bytes);
  if (!size) throw new Error(UNREADABLE_LOGO);
  const { width, height } = size;
  if (Math.max(width, height) > MAX_SIDE_PX)
    throw new Error(`Das Bild ist zu groß, höchstens ${MAX_SIDE_PX} Pixel je Seite.`);

  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><image width="${width}" height="${height}" href="data:image/png;base64,${base64Of(bytes)}"/></svg>`,
    type: 'png',
  };
};

const hexOf = (rgb: readonly number[]) =>
  `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;

const lightnessOf = ([r = 0, g = 0, b = 0]: readonly number[]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** The colours a logo brings, from its RGBA `pixels`: the strongest one, and a ground it can be read on. Null when nothing is drawn. */
export const logoColorsOf = (pixels: ArrayLike<number>): Direction['colors'] | null => {
  const groups = new Map<string, { count: number; sum: [number, number, number] }>();
  let light = 0;
  let count = 0;
  for (let at = 0; at < pixels.length; at += 4) {
    if ((pixels[at + 3] ?? 0) < 128) continue;
    const rgb: [number, number, number] = [pixels[at] ?? 0, pixels[at + 1] ?? 0, pixels[at + 2] ?? 0];
    const key = rgb.map((value) => value >> 5).join();
    const group = groups.get(key) ?? { count: 0, sum: [0, 0, 0] };
    group.count++;
    rgb.forEach((value, index) => (group.sum[index] = (group.sum[index] ?? 0) + value));
    groups.set(key, group);
    light += lightnessOf(rgb);
    count++;
  }
  if (!count) return null;
  const colors = [...groups.values()].map((group) => {
    const rgb = group.sum.map((value) => value / group.count);

    return { rgb, weight: group.count * (0.05 + (Math.max(...rgb) - Math.min(...rgb)) / 255) };
  });
  const strongest = colors.reduce((best, one) => (one.weight > best.weight ? one : best));
  const isLight = light / count > 0.8 && count < pixels.length / 4;

  return {
    primary: hexOf(strongest.rgb),
    background: isLight ? '#1a1a1a' : '#ffffff',
    text: isLight ? '#ffffff' : '#1a1a1a',
  };
};
