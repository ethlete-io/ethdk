import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cellAccentOf,
  cellThemesOf,
  configSurfaceDefinitionsOf,
  configSurfacesEntryOf,
  configSurfacesOf,
  surfaceDefinitionsOf,
  surfaceStandInsOf,
  withColorStandIn,
  withDefaultSurface,
  withSurfaceFallback,
  withSurfaceStandIn,
} from './theme-exports.mts';

const standIn = (name: string) => ({ name, standIn: true });
const themes = { colorThemes: [{ name: 'ink' }], surfaceThemes: [{ name: 'light' }] };

test('a picked colour name no theme registers draws with its stand-in', () => {
  assert.deepEqual(withColorStandIn(themes, 'accent', standIn).colorThemes, [
    { name: 'ink' },
    { name: 'accent', standIn: true },
  ]);
});

test('a registered or unpicked colour keeps the themes as they are', () => {
  assert.equal(withColorStandIn(themes, 'ink', standIn), themes);
  assert.equal(withColorStandIn(themes, null, standIn), themes);
  assert.equal(withColorStandIn(themes, undefined, standIn), themes);
});

const levels = {
  dark: [
    { name: 'studio-dark', type: 'dark', elevation: 0, isDefault: false, background: '15 15 15' },
    { name: 'studio-dark-1', type: 'dark', elevation: 1, isDefault: false, background: '32 32 32' },
  ],
  light: { name: 'studio-light', type: 'light', elevation: 0, isDefault: false, background: '255 255 255' },
};

test('the configured surface names travel in the theme entries and come back in order', () => {
  const entries = ['/p/foundations/colors/direction.component.ts?t=1', configSurfacesEntryOf(['dark', 'dark raised'])];

  assert.deepEqual(configSurfacesOf(entries), ['dark', 'dark raised']);
  assert.deepEqual(configSurfacesOf(['/p/a.ts']), []);
});

test('the surface definitions travel with the configured names', () => {
  const definitions = [{ name: 'night', type: 'dark', elevation: 0 }];
  const entries = [configSurfacesEntryOf(['night', 'a,b'], definitions)];

  assert.deepEqual(configSurfacesOf(entries), ['night', 'a,b']);
  assert.deepEqual(configSurfaceDefinitionsOf(entries), definitions);
  assert.deepEqual(configSurfaceDefinitionsOf(['/p/a.ts']), []);
});

test('a surface definition yields its name, type and elevation only', () => {
  assert.deepEqual(
    surfaceDefinitionsOf([
      { name: 'night', type: 'dark', elevation: 1, background: '1 1 1' },
      { name: 'broken', type: 'dark' },
      null,
    ]),
    [{ name: 'night', type: 'dark', elevation: 1 }],
  );
});

test('a stand-in takes its level from the definition of the surface, never from its name', () => {
  const surfaces = surfaceStandInsOf(['night', 'night-raised', 'dark-room'], levels, [
    { name: 'night', type: 'dark', elevation: 0 },
    { name: 'night-raised', type: 'dark', elevation: 1 },
  ]);

  assert.deepEqual(
    surfaces.map(({ name, type, background, isDefault }) => [name, type, background, isDefault]),
    [
      ['night', 'dark', '15 15 15', true],
      ['night-raised', 'dark', '32 32 32', false],
      ['dark-room', 'light', '255 255 255', false],
    ],
  );
});

test('a product without a theme part stands on stand-ins of its configured surfaces, the first the default', () => {
  const surfaces = surfaceStandInsOf(['dark', 'dark-elevated', 'paper'], levels, [
    { name: 'dark', type: 'dark', elevation: 0 },
    { name: 'dark-elevated', type: 'dark', elevation: 1 },
    { name: 'paper', type: 'light', elevation: 0 },
  ]);
  const themes = withSurfaceFallback(null, { surface: levels.light, color: { name: 'ink' }, surfaces });

  assert.deepEqual(
    themes.surfaceThemes.map(({ name, background, isDefault }) => [name, background, isDefault]),
    [
      ['dark', '15 15 15', true],
      ['dark-elevated', '32 32 32', false],
      ['paper', '255 255 255', false],
    ],
  );
});

const flagged = <S extends { isDefault?: boolean }>(theme: S, isDefault: boolean) => ({ ...theme, isDefault });
const merged = [
  { name: 'day', type: 'light', isDefault: true },
  { name: 'night', type: 'dark', isDefault: true },
];

test('a merged theme with a light and a dark default stands on the first configured surface only', () => {
  assert.deepEqual(
    withDefaultSurface(merged, 'night', { name: 'night', type: 'light', isDefault: false }, flagged).map(
      ({ name, isDefault }) => [name, isDefault],
    ),
    [
      ['day', false],
      ['night', true],
    ],
  );
});

test('a first configured surface no theme registers joins as the only default through its stand-in', () => {
  assert.deepEqual(
    withDefaultSurface(merged, 'midnight', { name: 'midnight', type: 'dark', isDefault: false }, flagged).map(
      ({ name, isDefault }) => [name, isDefault],
    ),
    [
      ['midnight', true],
      ['day', false],
      ['night', false],
    ],
  );
});

test('without a configured surface or a stand-in the defaults stay', () => {
  assert.deepEqual(withDefaultSurface(merged, undefined, undefined, flagged), merged);
  assert.deepEqual(withDefaultSurface(merged, 'midnight', undefined, flagged), merged);
});

test('a picked surface name no theme registers draws with its stand-in', () => {
  const picked = withSurfaceStandIn(themes, 'midnight', (name) => ({ name, standIn: true }));

  assert.deepEqual(picked.surfaceThemes, [{ name: 'light' }, { name: 'midnight', standIn: true }]);
  assert.equal(
    withSurfaceStandIn(themes, 'light', (name) => ({ name })),
    themes,
  );
});

const semantic = [
  { name: 'stand-in-error', type: 'error' },
  { name: 'stand-in-warning', type: 'warning' },
];
const fallback = { surface: { name: 'fallback' }, color: { name: 'fallback-ink' }, semantic };

test('a product without theme parts draws an error part with the semantic stand-ins', () => {
  assert.deepEqual(cellThemesOf({}, [], fallback).colorThemes, [{ name: 'fallback-ink' }, ...semantic]);
});

test('a semantic type the product registers keeps its own theme, a missing one takes the stand-in', () => {
  const error = { name: 'error', type: 'error' };

  assert.deepEqual(cellThemesOf({}, [{ colorThemes: [{ name: 'brand' }, error] }], fallback).colorThemes, [
    { name: 'brand' },
    error,
    semantic[1],
  ]);
});

test('a stand-in whose name a product theme of another type takes stays out', () => {
  const named = { name: 'stand-in-warning' };

  assert.deepEqual(cellThemesOf({}, [{ colorThemes: [named] }], fallback).colorThemes, [named, semantic[0]]);
});

test("a cell draws the accent its surface's colorThemeVariants swap the chosen one for", () => {
  const variants = {
    colorThemes: [{ name: 'brand', isDefault: true }, { name: 'brand-deep' }, { name: 'info' }],
    surfaceThemes: [
      { name: 'light', isDefault: true, colorThemeVariants: { brand: 'brand-deep' } },
      { name: 'dark', colorThemeVariants: { info: 'brand' } },
      { name: 'plain' },
    ],
  };

  assert.equal(cellAccentOf(variants, null), 'brand-deep');
  assert.equal(cellAccentOf(variants, { surface: null, color: 'info' }), 'info');
  assert.equal(cellAccentOf(variants, { surface: 'dark', color: 'info' }), 'brand');
  assert.equal(cellAccentOf(variants, { surface: 'dark', color: null }), null);
  assert.equal(cellAccentOf(variants, { surface: 'plain', color: 'brand' }), 'brand');
  assert.equal(cellAccentOf({ ...variants, colorThemes: [] }, null), null);
});
