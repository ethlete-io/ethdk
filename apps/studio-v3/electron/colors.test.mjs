import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  adoptedPaletteOf,
  colorRoundNumberOf,
  colorsCssOf,
  onColourOf,
  PALETTE_KEYS,
  paletteRoundOf,
} from './colors.mjs';
import { laterStepOf } from './questions.mjs';

const fixture = readFileSync(new URL('./fixtures/colors-round-1.json', import.meta.url), 'utf8');

test('a real colour round keeps its palettes, recommendation and every colour', () => {
  const round = paletteRoundOf(fixture, 1);
  const raw = JSON.parse(fixture);

  assert.equal(round.number, 1);
  assert.equal(round.palettes.length, raw.palettes.length);
  assert.equal(round.palettes.filter((palette) => palette.recommended).length, 1);
  for (const palette of round.palettes) {
    assert.deepEqual(Object.keys(palette.colors), PALETTE_KEYS);
    assert.ok(palette.name && palette.why);
  }
  assert.equal(round.palettes[0].colors.primary, raw.palettes[0].colors.primary.toLowerCase());
});

test('colour round file names give their number and never match a direction round', () => {
  assert.equal(colorRoundNumberOf('colors-round-1.json'), 1);
  assert.equal(colorRoundNumberOf('colors-round-12.json'), 12);
  assert.equal(colorRoundNumberOf('round-1.json'), null);
  assert.equal(colorRoundNumberOf('colors-round-1.json.tmp'), null);
});

test('an adopted palette keeps its round and becomes foundation tokens', () => {
  const palette = JSON.parse(fixture).palettes[0];
  const adopted = adoptedPaletteOf(JSON.stringify({ round: 1, ...palette }));
  const css = colorsCssOf(adopted);

  assert.equal(adopted.round, 1);
  assert.match(css, new RegExp(`--primary: ${adopted.colors.primary};`));
  assert.match(css, new RegExp(`--surface: ${adopted.colors.background};`));
  assert.match(css, new RegExp(`--danger: ${adopted.colors.danger};`));
  assert.match(css, /--on-primary: #(ffffff|000000);/);
  assert.throws(() => adoptedPaletteOf(JSON.stringify(palette)), /"round" fehlt/);
});

test('on-colours pick the readable side', () => {
  assert.equal(onColourOf('#1f2a22'), '#ffffff');
  assert.equal(onColourOf('#f5f7f2'), '#000000');
});

test('an adopted direction moves the guide to Farben', () => {
  assert.equal(laterStepOf('richtung', 'farben'), 'farben');
  assert.equal(laterStepOf('start', null), 'start');
  assert.equal(laterStepOf(null, null), null);
});

test('invalid colour rounds are refused with a readable reason', () => {
  const data = JSON.parse(fixture);
  const withPalettes = (palettes) => JSON.stringify({ ...data, palettes });
  const [first, second] = data.palettes;

  assert.doesNotThrow(() => paletteRoundOf(withPalettes([first]), 1));
  assert.throws(() => paletteRoundOf(withPalettes([]), 1), /ein bis vier/);
  assert.throws(() => paletteRoundOf(withPalettes([first, first]), 1), /eigene "id"/);
  assert.throws(
    () => paletteRoundOf(withPalettes([{ ...first, colors: { ...first.colors, danger: 'rot' } }, second]), 1),
    /colors.danger/,
  );
  const withoutMuted = { ...first.colors };
  delete withoutMuted.textMuted;
  assert.throws(() => paletteRoundOf(withPalettes([{ ...first, colors: withoutMuted }, second]), 1), /textMuted/);
});
