import { ICONS_PART } from '../src/app/foundations.mts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PartSummary } from './sketch-store.mts';
import { iconOverridesOf, withIconFoundation } from './icon-foundation.mts';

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

const onSdk = (designRoot: string) => {
  mkdirSync(designRoot, { recursive: true });
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { shop: { base: '@ethlete/components' } } }),
  );
};

// Tom (11.12.): a product that uses no icon yet has no foundations/icons in the tree; it appears with the first used icon.
test('an inherited icon foundation appears only once a part uses an icon', () =>
  withDesignRoot((root) => {
    const designRoot = join(root, '.ethlete', 'design');
    const partDir = join(designRoot, 'shop', 'components', 'badge');
    mkdirSync(partDir, { recursive: true });
    writeFileSync(join(partDir, 'direction.component.ts'), 'export default class A {}');
    writeFileSync(join(designRoot, 'shop', 'merged.json'), JSON.stringify({ 'components/badge': {} }));
    onSdk(designRoot);

    const none = withIconFoundation([], { designRoot, product: 'shop', look });
    assert.equal(
      none.some(({ part }) => part === ICONS_PART),
      false,
    );

    writeFileSync(
      join(partDir, 'direction.component.ts'),
      "import { Component } from '@angular/core';\n@Component({ template: '<i etIcon=\"et-star\"></i>' })\nexport default class A {}",
    );
    mkdirSync(join(root, 'node_modules', '@ethlete', 'components', 'fesm2022'), { recursive: true });
    writeFileSync(
      join(root, 'node_modules', '@ethlete', 'components', 'fesm2022', 'ethlete-components.mjs'),
      'const STAR_ICON = {\n\tname: "et-star",\n\tdata: ``\n};',
    );

    const used = withIconFoundation([], { designRoot, product: 'shop', look });
    assert.deepEqual(used.find(({ part }) => part === ICONS_PART)?.iconUse, ['et-star']);

    rmSync(join(designRoot, 'config.json'));
    assert.equal(
      withIconFoundation([], { designRoot, product: 'shop', look }).some(({ part }) => part === ICONS_PART),
      false,
      'a product without the SDK base inherits no icons',
    );
  }));

test('a product without a drawn icon foundation inherits one', () =>
  withDesignRoot((designRoot) => {
    mkdirSync(join(designRoot, 'shop', 'assets', 'icons'), { recursive: true });
    writeFileSync(join(designRoot, 'shop', 'assets', 'icons', 'et-plus.svg'), '<svg/>');
    onSdk(designRoot);
    const parts = withIconFoundation([drawnPart('foundations/colors')], { designRoot, product: 'shop', look });
    const icons = parts.find(({ part }) => part === ICONS_PART);

    assert.equal(parts.length, 2);
    assert.equal(icons?.inherited, true);
    assert.deepEqual(icons?.themes, look.themes);
    assert.deepEqual(icons?.iconOverrides, [{ name: 'et-plus', svg: '<svg/>' }]);
  }));

test('a drawn icon foundation stays the only one and carries the overrides', () =>
  withDesignRoot((designRoot) => {
    mkdirSync(join(designRoot, 'shop', 'assets', 'icons'), { recursive: true });
    writeFileSync(join(designRoot, 'shop', 'assets', 'icons', 'et-check.svg'), '<svg id="own"/>');

    const parts = withIconFoundation([drawnPart(ICONS_PART)], { designRoot, product: 'shop', look });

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
