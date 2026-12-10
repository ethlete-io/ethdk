import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PartSummary } from './sketch-store.mts';
import { ICON_FOUNDATION, iconOverridesOf, withIconFoundation } from './icon-foundation.mts';

const look = { themes: ['/theme.ts'], scale: { '--et-spacing': '4px' } };

const drawnPart = (part: string): PartSummary => ({
  product: 'shop',
  part,
  variant: null,
  entry: `/design/shop/${part}/direction.component.ts`,
  themes: [],
  scale: {},
  notes: [],
  changedAt: null,
  discarded: [],
  parent: null,
  widths: [],
});

const withDesignRoot = (run: (designRoot: string) => void) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'icon-foundation-'));

  try {
    run(designRoot);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
};

test('a product without a drawn icon foundation inherits one', () =>
  withDesignRoot((designRoot) => {
    const parts = withIconFoundation([drawnPart('foundations/colors')], { designRoot, product: 'shop', look });
    const icons = parts.find(({ part }) => part === ICON_FOUNDATION);

    assert.equal(parts.length, 2);
    assert.equal(icons?.inherited, true);
    assert.deepEqual(icons?.themes, look.themes);
    assert.deepEqual(icons?.iconOverrides, []);
  }));

test('a drawn icon foundation stays the only one and carries the overrides', () =>
  withDesignRoot((designRoot) => {
    mkdirSync(join(designRoot, 'shop', 'assets', 'icons'), { recursive: true });
    writeFileSync(join(designRoot, 'shop', 'assets', 'icons', 'et-check.svg'), '<svg id="own"/>');

    const parts = withIconFoundation([drawnPart(ICON_FOUNDATION)], { designRoot, product: 'shop', look });

    assert.equal(parts.length, 1);
    assert.equal(parts[0]?.inherited, undefined);
    assert.deepEqual(parts[0]?.iconOverrides, [{ name: 'et-check', svg: '<svg id="own"/>' }]);
  }));

test('only svg files in assets/icons override an icon', () =>
  withDesignRoot((designRoot) => {
    const dir = join(designRoot, 'shop', 'assets', 'icons');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'et-plus.svg'), '<svg/>');
    writeFileSync(join(dir, 'notes.txt'), 'x');

    assert.deepEqual(
      iconOverridesOf(designRoot, 'shop').map(({ name }) => name),
      ['et-plus'],
    );
  }));
