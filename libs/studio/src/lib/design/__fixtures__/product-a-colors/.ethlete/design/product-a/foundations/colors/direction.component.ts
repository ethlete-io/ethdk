import type { ColorTheme, SurfaceTheme, ThemeColorMap } from '@ethlete/core';

type Rgb = `${number} ${number} ${number}`;

const parse = (c: Rgb) => c.split(' ').map(Number) as [number, number, number];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => {
  const [ar, ag, ab] = parse(a);
  const [br, bg, bb] = parse(b);
  return `${Math.round(ar + (br - ar) * t)} ${Math.round(ag + (bg - ag) * t)} ${Math.round(ab + (bb - ab) * t)}`;
};
const states = (base: Rgb, page: Rgb, toward: Rgb = '0 0 0'): ThemeColorMap => ({
  default: base,
  hover: mix(base, toward, 0.12),
  focus: mix(base, toward, 0.12),
  active: mix(base, toward, 0.22),
  disabled: mix(base, page, 0.55),
});
const swatch = (base: Rgb, on: Rgb, ink: Rgb, page: Rgb, toward?: Rgb) => ({
  color: states(base, page, toward),
  onColor: { default: on },
  inkColor: { default: ink, hover: mix(ink, '0 0 0', 0.15) },
});

const page: Rgb = '250 248 243';
const text: Rgb = '17 20 24';

export const surfaceThemes: SurfaceTheme[] = [
  {
    name: 'page',
    type: 'light',
    elevation: 0,
    isDefault: true,
    background: page,
    color: text,
    colorMuted: '84 88 96',
    colorSubtle: '104 108 116',
    border: '226 221 210',
  },
  {
    name: 'card',
    type: 'light',
    elevation: 1,
    background: '255 255 255',
    color: text,
    colorMuted: '84 88 96',
    colorSubtle: '104 108 116',
    border: '232 228 220',
  },
  {
    name: 'raised',
    type: 'light',
    elevation: 2,
    background: '255 255 255',
    color: text,
    colorMuted: '84 88 96',
    colorSubtle: '104 108 116',
    border: '218 213 202',
  },
];

export const colorThemes: ColorTheme[] = [
  { name: 'brand', isDefault: true, primary: swatch('31 58 127', '255 255 255', '31 58 127', page) },
  { name: 'accent', primary: swatch('154 205 205', '17 40 90', '22 108 110', page) },
  { name: 'success', type: 'success', primary: swatch('34 120 72', '255 255 255', '28 104 62', page) },
  { name: 'warning', type: 'warning', primary: swatch('232 160 40', '40 26 0', '150 92 0', page) },
  { name: 'error', type: 'error', primary: swatch('180 35 40', '255 255 255', '166 30 36', page) },
];

export const themes = { colorThemes, surfaceThemes };
