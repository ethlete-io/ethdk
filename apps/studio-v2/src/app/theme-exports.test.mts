import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withColorStandIn } from './theme-exports.mts';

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
