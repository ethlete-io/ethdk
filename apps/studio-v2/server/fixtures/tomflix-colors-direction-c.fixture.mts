import { Component } from '@angular/core';
import { ColorTheme, SurfaceTheme, ThemeSwatch } from '@ethlete/core';

type Rgb = readonly [number, number, number];
const str = ([r, g, b]: Rgb) => `${Math.round(r)} ${Math.round(g)} ${Math.round(b)}` as const;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

const swatch = (base: Rgb, on: Rgb, bg: Rgb): ThemeSwatch => ({
  color: {
    default: str(base),
    hover: str(mix(base, WHITE, 0.12)),
    focus: str(mix(base, WHITE, 0.12)),
    active: str(mix(base, BLACK, 0.15)),
    disabled: str(mix(base, bg, 0.6)),
  },
  onColor: { default: str(on), disabled: str(mix(on, bg, 0.4)) },
  inkColor: { default: str(mix(base, WHITE, 0.2)), hover: str(mix(base, WHITE, 0.32)) },
});

const surface = (name: string, elevation: number, bg: Rgb, text: Rgb, isDefault = false): SurfaceTheme => ({
  name,
  type: 'dark',
  elevation,
  isDefault,
  background: str(bg),
  color: str(text),
  colorMuted: str(mix(text, bg, 0.25)),
  colorSubtle: str(mix(text, bg, 0.4)),
  border: str(mix(text, bg, 0.84)),
});

const BG: Rgb = [11, 15, 26];
const TEXT: Rgb = [232, 238, 248];

const brandTheme = {
  name: 'brand',
  isDefault: true,
  primary: swatch([120, 218, 248], [4, 20, 30], BG),
  secondary: swatch([176, 144, 255], [16, 8, 36], BG),
} satisfies ColorTheme;
const successTheme: ColorTheme = {
  name: 'success',
  type: 'success',
  primary: swatch([118, 228, 172], [8, 24, 14], BG),
};
const warningTheme: ColorTheme = { name: 'warning', type: 'warning', primary: swatch([244, 184, 76], [32, 20, 4], BG) };
const errorTheme: ColorTheme = { name: 'error', type: 'error', primary: swatch([255, 156, 168], [32, 8, 6], BG) };

export const colorThemes: ColorTheme[] = [brandTheme, successTheme, warningTheme, errorTheme];

const sunken = surface('dark-sunken', -1, [6, 9, 17], TEXT);
const base = surface('dark', 0, BG, TEXT, true);
const elev = surface('dark-elevated', 1, [21, 28, 44], TEXT);
const elev2 = surface('dark-elevated-2', 2, [33, 42, 63], TEXT);

export const surfaceThemes: SurfaceTheme[] = [sunken, base, elev, elev2];

@Component({ selector: 'et-colors-board', template: `<div></div>` })
export class ColorsBoard {}
