import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { drawnMaterialOf, materialVarsOf, siteStyleOf } from '../src/app/direction-theme.ts';
import { adoptedPaletteOf, colorsCssOf, paletteRoundOf } from './colors.mjs';
import { adoptOption } from './adopt.mjs';

const glassRound = readFileSync(new URL('./fixtures/colors-round-glass.json', import.meta.url), 'utf8');
const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');
const direction = JSON.parse(readFileSync(new URL('./fixtures/direction-glass.json', import.meta.url), 'utf8'));

test('a palette material becomes the material tokens; without one they stay opaque', () => {
  const [glass, flat] = paletteRoundOf(glassRound, 1).palettes;

  assert.deepEqual(materialVarsOf(glass.colors), {
    '--material-surface': 'rgb(30 33 40 / 0.62)',
    '--material-blur': '18px',
    '--material-edge': 'rgb(236 238 242 / 0.14)',
  });
  assert.deepEqual(materialVarsOf(flat.colors), {
    '--material-surface': flat.colors.surface,
    '--material-blur': '0px',
    '--material-edge': flat.colors.border,
  });
  const style = siteStyleOf(direction, { palette: glass.colors, typography: null, spacing: null });
  assert.equal(style['--material-blur'], '18px');
  assert.equal(siteStyleOf(direction, { palette: null, typography: null, spacing: null })['--material-blur'], '0px');
});

test('a material outside its range is refused with a readable reason', () => {
  const round = JSON.parse(glassRound);
  round.palettes[0].colors.material.alpha = 0.1;
  assert.throws(() => paletteRoundOf(JSON.stringify(round), 1), /material\.alpha muss eine Zahl von 0\.3 bis 1 sein/);
  round.palettes[0].colors.material = 'glas';
  assert.throws(() => paletteRoundOf(JSON.stringify(round), 1), /"alpha", "blur" und "edge"/);
});

test('the prompt asks for the material with the colours of a direction and lets sections use it', () => {
  assert.match(prompt, /"material": \{ "alpha": <Zahl>, "blur": <px>, "edge": <Zahl> \}/u);
  assert.match(prompt, /`var\(--material-surface\)`, `var\(--material-blur\)`/u);
});

test('a fake agent run of the Farben step: the adopted glass palette writes the material into colors.css', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v3-farben-'));
  try {
    const folder = join(root, 'product');
    mkdirSync(join(folder, 'start'), { recursive: true });
    writeFileSync(join(folder, 'product.json'), JSON.stringify({ name: 'Probe' }));
    writeFileSync(join(folder, 'start', 'direction.json'), JSON.stringify(direction));
    writeFileSync(join(folder, 'start', 'colors-round-1.json'), glassRound);

    await adoptOption(folder, { step: 'farben', round: 1, id: 'a' });

    const css = readFileSync(join(folder, 'foundations', 'colors', 'colors.css'), 'utf8');
    assert.match(css, /--material-surface: rgb\(30 33 40 \/ 0\.62\);/u);
    assert.match(css, /--material-blur: 18px;/u);
    assert.match(css, /--material-edge: rgb\(236 238 242 \/ 0\.14\);/u);
    const adopted = adoptedPaletteOf(readFileSync(join(folder, 'foundations', 'colors', 'colors.json'), 'utf8'));
    assert.deepEqual(adopted.colors.material, { alpha: 0.62, blur: 18, edge: 0.14 });
    assert.equal(colorsCssOf(adopted), css);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('an opaque material without blur and edge is no material to draw', () => {
  assert.equal(drawnMaterialOf({ material: { alpha: 1, blur: 0, edge: 0 } }), null);
  assert.equal(drawnMaterialOf({}), null);
  for (const material of [
    { alpha: 0.9, blur: 0, edge: 0 },
    { alpha: 1, blur: 4, edge: 0 },
    { alpha: 1, blur: 0, edge: 0.1 },
  ]) {
    assert.deepEqual(drawnMaterialOf({ material }), material);
  }
});
