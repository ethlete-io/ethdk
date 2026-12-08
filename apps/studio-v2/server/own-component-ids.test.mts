import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { withOwnComponentIds } from './own-component-ids.mts';

const compiled = readFileSync(
  new URL('./__fixtures__/typography-edit/direction.compiled.js.txt', import.meta.url),
  'utf8',
);

const appendedOf = (code: string) => {
  const own = withOwnComponentIds(code);

  assert.ok(own !== null && own.startsWith(code));

  return own.slice(code.length);
};

const evaluate = (appended: string, ids: Record<string, string>) => {
  const types = Object.fromEntries(Object.entries(ids).map(([name, id]) => [name, { ɵcmp: { id } }]));

  new Function(...Object.keys(types), appended)(...Object.values(types));

  return Object.fromEntries(Object.entries(types).map(([name, type]) => [name, type.ɵcmp.id]));
};

test('gives the merged typography part and its edit copy different ids for the same piece', () => {
  const appended = appendedOf(compiled);
  const ids = { BridgeHeading: 'c4227512554', BridgeLabel: 'c1', DirectionComponent: 'c2' };

  const merged = evaluate(appended, ids);
  const edit = evaluate(appended, ids);

  assert.deepEqual(Object.keys(merged), ['BridgeHeading', 'BridgeLabel', 'DirectionComponent']);
  assert.notEqual(merged['BridgeHeading'], edit['BridgeHeading']);
  assert.notEqual(merged['BridgeLabel'], edit['BridgeLabel']);
  assert.ok(merged['BridgeHeading']?.startsWith('c4227512554-'));
});

test('leaves code without a component alone', () => {
  assert.equal(withOwnComponentIds('export const fontBody = "serif";'), null);
});
