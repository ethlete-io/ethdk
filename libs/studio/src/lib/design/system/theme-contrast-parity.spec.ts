import '@angular/compiler';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ContrastColorTheme, ContrastSurfaceTheme, drawnThemeOf } from './theme-contrast';

type Resolve = (surface: unknown, chosenName: string) => string;

const CORE_RESOLVER = '../../../../../core/src/lib/theming/color-theme-variant';

let resolveColorThemeVariant: Resolve;

beforeAll(async () => {
  ({ resolveColorThemeVariant } = await vi.importActual<{ resolveColorThemeVariant: Resolve }>(CORE_RESOLVER));
});

const swatch = (color: string) => ({ color: { default: color }, onColor: { default: '#fff' } });

const themes: ContrastColorTheme[] = [
  { name: 'brand', isDefault: true, primary: swatch('#0a0') },
  { name: 'brand-light', primary: swatch('#6c6') },
  { name: 'brand-dark', primary: swatch('#040') },
  { name: 'surface', primary: swatch('#888') },
  { name: 'other', primary: swatch('#00f') },
];

const surface = (name: string, colorThemeVariants?: Partial<Record<string, string>>): ContrastSurfaceTheme => ({
  name,
  background: '#fff',
  color: '#000',
  colorMuted: '#000',
  colorSubtle: '#000',
  colorThemeVariants,
});

const light = surface('light', { brand: 'brand-dark' });
const dark = surface('dark', { brand: 'brand-light', surface: 'other' });
const plain = surface('plain');

describe('drawnThemeOf matches core resolveColorThemeVariant', () => {
  const cases = [light, dark, plain].flatMap((s) => themes.map((t) => [s, t] as const));

  it.each(cases)('surface %# agrees with core', (s, chosen) => {
    const drawn = drawnThemeOf(s, { chosen, themes });
    const expected = resolveColorThemeVariant(s, chosen.name);

    expect(drawn?.name).toBe(expected);
  });

  it('swaps per surface and keeps an accent without an entry', () => {
    const brand = themes[0]!;

    expect(drawnThemeOf(light, { chosen: brand, themes })?.name).toBe('brand-dark');
    expect(drawnThemeOf(dark, { chosen: brand, themes })?.name).toBe('brand-light');
    expect(drawnThemeOf(light, { chosen: themes[4]!, themes })?.name).toBe('other');
  });
});
