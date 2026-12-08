import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fontFaceOf, fontFamiliesOf, productFontCss } from './product-fonts.mts';

test('reads family, weight and style from a font file name', () => {
  assert.deepEqual(fontFaceOf('PlayfairDisplay-Bold.woff2'), {
    family: 'Playfair Display',
    weight: 700,
    style: 'normal',
    format: 'woff2',
  });
  assert.deepEqual(fontFaceOf('source-sans-3-600-italic.woff'), {
    family: 'Source Sans 3',
    weight: 600,
    style: 'italic',
    format: 'woff',
  });
  assert.deepEqual(fontFaceOf('big-shoulders-display-800.ttf'), {
    family: 'Big Shoulders Display',
    weight: 800,
    style: 'normal',
    format: 'truetype',
  });
  assert.deepEqual(fontFaceOf('Inter-SemiBoldItalic.otf'), {
    family: 'Inter',
    weight: 600,
    style: 'italic',
    format: 'opentype',
  });
  assert.deepEqual(fontFaceOf('Manrope.woff2'), { family: 'Manrope', weight: 400, style: 'normal', format: 'woff2' });
  assert.equal(fontFaceOf('licence.txt'), null);
});

const productWithFonts = (files: string[]) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-fonts-'));
  const fonts = join(designRoot, 'tomflix', 'assets', 'fonts');

  mkdirSync(fonts, { recursive: true });
  for (const file of files) writeFileSync(join(fonts, file), '');

  return { designRoot, productDir: join(designRoot, 'tomflix') };
};

test('names each family a product ships once', () => {
  const { designRoot, productDir } = productWithFonts([
    'source-sans-3-600-normal.woff2',
    'manrope-800-normal.woff2',
    'source-sans-3-400-normal.woff2',
    'OFL.txt',
  ]);

  try {
    assert.deepEqual(fontFamiliesOf(productDir), ['Manrope', 'Source Sans 3']);
    assert.deepEqual(fontFamiliesOf(join(designRoot, 'farn')), []);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('declares one @font-face per font file, served from the product folder', () => {
  const { designRoot } = productWithFonts(['PlayfairDisplay-Bold.woff2', 'PlayfairDisplay-Italic.woff2']);

  try {
    const rules = productFontCss(designRoot).split('\n');

    assert.equal(rules.length, 2);
    assert.equal(
      rules[0],
      '@font-face { font-family: "Playfair Display"; font-weight: 700; font-style: normal; font-display: block; ' +
        `src: url("/@fs${designRoot}/tomflix/assets/fonts/PlayfairDisplay-Bold.woff2") format("woff2"); }`,
    );
    assert.match(rules[1] ?? '', /font-weight: 400; font-style: italic;/u);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});
