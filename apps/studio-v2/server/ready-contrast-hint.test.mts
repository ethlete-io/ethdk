import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { inheritedContrastHintsOf } from './sketch-ready.mts';

const COLOURS = join(
  import.meta.dirname,
  '../../../libs/studio/src/lib/design/system/__fixtures__/colors-badge-contrast',
);
const BADGE = '<div etProvideSurface="dark-elevated"><et-badge color="success">Neu</et-badge></div>';

test('the badge contrast hint names the rendered colour and surface once for both directions', () => {
  const product = mkdtempSync(join(tmpdir(), 'ready-contrast-'));

  try {
    mkdirSync(join(product, 'foundations'), { recursive: true });
    cpSync(COLOURS, join(product, 'foundations/colors'), { recursive: true });
    writeFileSync(join(product, 'merged.json'), JSON.stringify({ 'foundations/colors': {} }));

    const hints = inheritedContrastHintsOf(product, [
      { key: 'a', source: BADGE },
      { key: 'b', source: BADGE },
    ]);

    assert.equal(hints.length, 1);
    assert.match(hints[0]?.message ?? '', /^Richtung a, b: colour theme success: text on its tint/u);
    assert.match(hints[0]?.message ?? '', /\(2x\)$/u);
    assert.doesNotMatch(hints[0]?.message ?? '', /dark-elevated-2|light|brand|error/u);
    assert.match(hints[0]?.message ?? '', /darken the success text/u);
  } finally {
    rmSync(product, { recursive: true, force: true });
  }
});

test('a badge on a surface where it reads gets no hint', () => {
  const product = mkdtempSync(join(tmpdir(), 'ready-contrast-'));

  try {
    mkdirSync(join(product, 'foundations'), { recursive: true });
    cpSync(COLOURS, join(product, 'foundations/colors'), { recursive: true });
    writeFileSync(join(product, 'merged.json'), JSON.stringify({ 'foundations/colors': {} }));

    assert.deepEqual(
      inheritedContrastHintsOf(product, [{ key: 'a', source: '<et-badge color="success">Neu</et-badge>' }]),
      [],
    );
  } finally {
    rmSync(product, { recursive: true, force: true });
  }
});

test('a filled badge gets no tint hint where the tonal one does', () => {
  const product = mkdtempSync(join(tmpdir(), 'ready-contrast-'));

  try {
    mkdirSync(join(product, 'foundations'), { recursive: true });
    cpSync(COLOURS, join(product, 'foundations/colors'), { recursive: true });
    writeFileSync(join(product, 'merged.json'), JSON.stringify({ 'foundations/colors': {} }));

    const filled = BADGE.replace('<et-badge', '<et-badge variant="filled"');
    assert.deepEqual(inheritedContrastHintsOf(product, [{ key: 'a', source: filled }]), []);
    assert.equal(inheritedContrastHintsOf(product, [{ key: 'a', source: BADGE }]).length, 1);
  } finally {
    rmSync(product, { recursive: true, force: true });
  }
});
