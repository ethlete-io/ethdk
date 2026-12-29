import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { productThemesOf } from '../src/app/direction-theme.ts';
import { farbenThemesOf } from '../src/app/farben-themes.ts';
import { foundationCanvasOf } from '../src/app/foundation-canvas.ts';
import { adoptedPaletteOf, paletteRoundOf } from './colors.mjs';
import { THEMES_FILE, themesTextOf } from './product-themes.mjs';
import { storeBase } from './sdk-base.mjs';
import { sdkCheckOf, weakPairsOf } from './sdk-rules.mjs';

const adopted = JSON.parse(await readFile(new URL('./fixtures/direction-glass.json', import.meta.url), 'utf8'));
const round = paletteRoundOf(await readFile(new URL('./fixtures/colors-round-glass.json', import.meta.url), 'utf8'), 1);
const [palette] = round.palettes;
const themes = productThemesOf(adopted, palette.colors);
const picked = JSON.stringify({ ...palette, round: 1, colors: {} });

const findingsOf = async (t, productThemes, base = 'sdk') => {
  const root = await mkdtemp(join(tmpdir(), 'studio-farben-themes-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, 'produkt');
  await mkdir(join(folder, 'foundations', 'colors'), { recursive: true });
  await writeFile(join(folder, THEMES_FILE), themesTextOf(productThemes));
  await storeBase(root, 'produkt', base);

  return sdkCheckOf({ root, productId: 'produkt', folder });
};

for (const count of [3, 5]) {
  test(`checks the last of ${count} SDK surface levels using its own text and background`, async (t) => {
    const surfaceThemes = Array.from({ length: count }, (_, elevation) => ({
      ...themes.surfaceThemes[0],
      name: themes.surfaceThemes[elevation]?.name ?? `ebene-${elevation}`,
      elevation,
      isDefault: elevation === 0,
    }));
    const last = surfaceThemes.at(-1);
    last.color = last.background;
    const [main, ...others] = themes.colorThemes;
    const colorThemes = [{ ...main, primary: { ...main.primary, inkColor: { default: last.background } } }, ...others];
    const productThemes = { colorThemes, surfaceThemes: [...surfaceThemes].reverse() };
    const { colors } = adoptedPaletteOf(picked, themesTextOf(productThemes));
    const preview = farbenThemesOf(colors.themes);
    const keys = weakPairsOf(productThemes).map(({ key }) => key);

    assert.deepEqual(
      preview.surfaces.map(({ name }) => name),
      surfaceThemes.map(({ name }) => name),
    );
    assert.deepEqual(preview.surfaces.at(-1), {
      name: last.name,
      label: `Stufe ${count - 1}`,
      style: {
        '--et-surface-background': `rgb(${last.background})`,
        '--et-surface-text': `rgb(${last.color})`,
        '--et-surface-text-muted': `rgb(${last.colorMuted})`,
        '--et-surface-border': `rgb(${last.border})`,
      },
      tint: `rgb(${last.tint})`,
    });
    assert.ok(keys.includes(`color:${last.name}`), keys.join());
    assert.ok(keys.includes(`tone-text:${last.name}`), keys.join());
    assert.deepEqual(await findingsOf(t, productThemes), [], 'the agent is sent nothing about it');
  });
}

const levelOf = (type, elevation, colours = {}) => ({
  ...themes.surfaceThemes[0],
  name: `${type}-${elevation}`,
  type,
  elevation,
  isDefault: type === 'dark' && elevation === 0,
  ...colours,
});
const PAPER = { background: '255 255 255', color: '20 20 20', colorMuted: '70 70 70', colorSubtle: '90 90 90' };

test('keeps the surfaces of one type together, the type of the default surface first', () => {
  const surfaceThemes = [levelOf('light', 0), levelOf('dark', 1), levelOf('light', 1), levelOf('dark', 0)];

  assert.deepEqual(
    farbenThemesOf({ ...themes, surfaceThemes }).surfaces.map(({ name }) => name),
    ['dark-0', 'dark-1', 'light-0', 'light-1'],
  );
});

test('the generated levels carry the names of the SDK scheme, and the person reads German words for all generated names', () => {
  const preview = farbenThemesOf(themes);

  assert.deepEqual(
    preview.surfaces.map(({ name, label }) => [name, label]),
    [
      ['dark', 'Grund'],
      ['dark-elevated', 'Stufe 1'],
      ['dark-elevated-2', 'Stufe 2'],
    ],
  );
  assert.deepEqual(
    preview.colors.map(({ label }) => label),
    ['Primär', 'Akzent', 'Erfolg', 'Hinweis', 'Fehler'],
  );
  const mixed = farbenThemesOf({ ...themes, surfaceThemes: [levelOf('dark', 0), levelOf('light', 1)] });
  assert.deepEqual(
    mixed.surfaces.map(({ label }) => label),
    ['Grund, dunkel', 'Stufe 1, hell'],
  );
});

test('the main colour is measured on the surfaces of the default type only', () => {
  const surfaceThemes = [...themes.surfaceThemes, levelOf('light', 0, PAPER)];

  assert.deepEqual(weakPairsOf({ ...themes, surfaceThemes }), []);
});

test('the level Studio derives itself is no weak pair, the same level changed by hand is one', () => {
  assert.deepEqual(weakPairsOf(themes), []);
  const [ground, card, raised] = themes.surfaceThemes;
  const weak = { ...raised, colorMuted: raised.background };
  const byHand = { ...weak, background: card.background };

  assert.deepEqual(weakPairsOf({ ...themes, surfaceThemes: [ground, card, weak] }), []);
  assert.deepEqual(
    weakPairsOf({ ...themes, surfaceThemes: [ground, card, byHand] }).map(({ key }) => key),
    ['colorMuted:dark-elevated-2'],
  );
});

test('reads a file with fewer themes and different colour names', () => {
  const primary = {
    ...themes.colorThemes[0].primary,
    color: { ...themes.colorThemes[0].primary.color, default: '210 75% 30%' },
    onColor: { default: '250 250 250', hover: '13 14 15', disabled: '42 43 44' },
  };
  const productThemes = {
    surfaceThemes: [{ ...themes.surfaceThemes[0], name: 'grund' }],
    colorThemes: [
      { ...themes.colorThemes[0], name: 'nachtblau', primary },
      { ...themes.colorThemes[2], name: 'minze' },
    ],
  };
  const { colors } = adoptedPaletteOf(picked, themesTextOf(productThemes));

  assert.deepEqual(colors.themes, productThemes);
  const preview = farbenThemesOf(colors.themes);
  assert.deepEqual(
    preview.colors.map(({ name }) => name),
    ['nachtblau', 'minze'],
  );
  assert.deepEqual(
    preview.colors[0].states.map(({ key, fill, text }) => [key, fill, text]),
    [
      ['default', 'hsl(210 75% 30%)', 'rgb(250 250 250)'],
      ['hover', `rgb(${primary.color.active})`, 'rgb(13 14 15)'],
      ['focus', `rgb(${primary.color.focus})`, 'rgb(13 14 15)'],
      ['active', 'color-mix(in srgb, hsl(210 75% 30%) 96%, rgb(13 14 15))', 'rgb(13 14 15)'],
      ['disabled', `rgb(${primary.color.disabled})`, 'rgb(42 43 44)'],
    ],
  );
});

const colorCanvasOf = (base, colors = null) =>
  foundationCanvasOf({ base, colors, colorRounds: [round], logoSvgs: {}, iconSvgs: {} }, { step: 'farben', adopted });

test('an SDK proposal previews the themes that picking it writes', () => {
  assert.deepEqual(colorCanvasOf('sdk').rounds[0].options[0].palette.themes, themes);
});

test('a product without the SDK base keeps its flat palette and ignores a theme file', async (t) => {
  const { current, rounds } = colorCanvasOf(null, { ...palette, round: 1 });
  assert.deepEqual(current.palette, palette.colors);
  assert.deepEqual(rounds[0].options[0].palette, palette.colors);
  assert.deepEqual(await findingsOf(t, themes, null), []);
});
