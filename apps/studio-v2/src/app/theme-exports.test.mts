import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  configSurfacesEntryOf,
  configSurfacesOf,
  surfaceStandInsOf,
  withColorStandIn,
  withSurfaceFallback,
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

test('a product without a theme part stands on stand-ins of its configured surfaces, the first the default', () => {
  const surfaces = surfaceStandInsOf(['dark', 'dark-elevated', 'paper'], levels);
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
