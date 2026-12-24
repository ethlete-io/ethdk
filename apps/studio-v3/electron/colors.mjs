import { materialVarsOf } from '../src/app/direction-theme.ts';
import { withThemeColors } from './product-themes.mjs';
import { repliesOf } from './replies.mjs';

export const PALETTE_KEYS = [
  'primary',
  'accent',
  'background',
  'surface',
  'border',
  'text',
  'textMuted',
  'success',
  'warning',
  'danger',
];

const ROUND_FILE = /^colors-round-(\d+)\.json$/;
const HEX = /^#[0-9a-f]{6}$/i;
const WHITE = '#ffffff';
const BLACK = '#000000';

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const textOf = (value, where) => {
  if (!isText(value)) throw new Error(`${where} fehlt`);

  return value.trim();
};

const colourOf = (value, where) => {
  if (typeof value !== 'string' || !HEX.test(value)) throw new Error(`${where} muss eine Farbe wie #1a2b3c sein`);

  return value.toLowerCase();
};

const MATERIAL_RANGES = { alpha: [0.3, 1], blur: [0, 40], edge: [0, 0.4] };

const materialOf = (material, where) => {
  if (material === undefined) return {};
  if (!material || typeof material !== 'object') throw new Error(`${where} braucht "alpha", "blur" und "edge"`);

  return {
    material: Object.fromEntries(
      Object.entries(MATERIAL_RANGES).map(([key, [min, max]]) => {
        const value = material[key];
        if (typeof value !== 'number' || !(value >= min && value <= max)) {
          throw new Error(`${where}.${key} muss eine Zahl von ${min} bis ${max} sein`);
        }

        return [key, value];
      }),
    ),
  };
};

const paletteOf = (palette, index, themes = null) => {
  const where = `Palette ${index + 1}`;
  if (!palette || !isText(palette.id)) throw new Error(`${where} braucht "id"`);

  return {
    id: palette.id.trim(),
    name: textOf(palette.name, `${where}.name`),
    why: textOf(palette.why, `${where}.why`),
    recommended: palette.recommended === true,
    colors: {
      ...(themes
        ? { ...palette.colors, themes }
        : Object.fromEntries(
            PALETTE_KEYS.map((key) => [key, colourOf(palette.colors?.[key], `${where}.colors.${key}`)]),
          )),
      ...materialOf(palette.colors?.material, `${where}.colors.material`),
    },
  };
};

const luminance = (hex) => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;

    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a, b) => {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);

  return (light + 0.05) / (dark + 0.05);
};

/** White or black, whichever reads better on the given fill colour. */
export const onColourOf = (fill) => (contrast(WHITE, fill) >= contrast(BLACK, fill) ? WHITE : BLACK);

/** The round number of a `start/colors-round-<n>.json` file name, or null for any other file. */
export function colorRoundNumberOf(fileName) {
  const match = ROUND_FILE.exec(fileName);

  return match ? Number(match[1]) : null;
}

/** Parses one `start/colors-round-<n>.json`, a round of two to four colour palettes. */
export function paletteRoundOf(text, number) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.palettes) || data.palettes.length < 2 || data.palettes.length > 4) {
    throw new Error('"palettes" braucht zwei bis vier Paletten');
  }

  const palettes = data.palettes.map((palette, index) => paletteOf(palette, index));
  if (new Set(palettes.map((palette) => palette.id)).size !== palettes.length) {
    throw new Error('Jede Palette braucht eine eigene "id"');
  }

  return { number, note: isText(data.note) ? data.note.trim() : '', palettes, replies: repliesOf(data.replies) };
}

/** Parses `foundations/colors/colors.json`, the adopted palette with its round; a product with the SDK base gives the text of its themes, which hold its colours. */
export function adoptedPaletteOf(text, themesText = null) {
  const picked = JSON.parse(text);
  const { data, themes } = themesText === null ? { data: picked } : withThemeColors(picked, themesText);
  if (!data || typeof data.round !== 'number') throw new Error('"round" fehlt');

  return { round: data.round, ...paletteOf(data, 0, themes ?? null) };
}

/** The product's `foundations/colors/colors.css`: the adopted palette and its material as `:root` custom properties. */
export function colorsCssOf(palette) {
  const { colors } = palette;
  const lines = [
    ['surface', colors.background],
    ['surface-elevated', colors.surface],
    ['surface-border', colors.border],
    ['text', colors.text],
    ['text-muted', colors.textMuted],
    ['primary', colors.primary],
    ['on-primary', onColourOf(colors.primary)],
    ['accent', colors.accent],
    ['on-accent', onColourOf(colors.accent)],
    ['success', colors.success],
    ['on-success', onColourOf(colors.success)],
    ['warning', colors.warning],
    ['on-warning', onColourOf(colors.warning)],
    ['danger', colors.danger],
    ['on-danger', onColourOf(colors.danger)],
    ...Object.entries(materialVarsOf(colors)).map(([name, value]) => [name.slice(2), value]),
  ].map(([name, value]) => `  --${name}: ${value};`);

  return `body {\n  margin: 0;\n  background: var(--surface);\n  color: var(--text);\n}\n\n:root {\n${lines.join('\n')}\n}\n`;
}
