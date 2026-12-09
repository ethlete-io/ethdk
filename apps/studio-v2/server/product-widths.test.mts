import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { productWidthsOf } from './product-widths.mts';

const designRootWith = (t: TestContext, presets?: unknown) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-widths-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  writeFileSync(join(designRoot, 'config.json'), JSON.stringify({ products: { 'app-a': { presets } } }));
  return designRoot;
};

test('a product without presets is drawn in phone 390 x 844 and desktop 1440 x 900', (t) => {
  assert.deepEqual(productWidthsOf(designRootWith(t), 'app-a'), [
    { name: 'phone', width: 390, height: 844 },
    { name: 'desktop', width: 1440, height: 900 },
  ]);
});

test('a desktop app lists only desktop', (t) => {
  const designRoot = designRootWith(t, { desktop: { width: 1440, height: 900 } });

  assert.deepEqual(productWidthsOf(designRoot, 'app-a'), [{ name: 'desktop', width: 1440, height: 900 }]);
});

test('a phone app lists only phone', (t) => {
  const designRoot = designRootWith(t, { phone: { width: 390, height: 844 } });

  assert.deepEqual(productWidthsOf(designRoot, 'app-a'), [{ name: 'phone', width: 390, height: 844 }]);
});

test('a bad entry is an error naming it, not the default', (t) => {
  const designRoot = designRootWith(t, { phone: { width: 390, height: 844 }, tablet: { width: '820' } });

  assert.throws(() => productWidthsOf(designRoot, 'app-a'), /presets\.tablet .*positive integer width and height/u);
});

test('an empty presets object is an error', (t) => {
  assert.throws(() => productWidthsOf(designRootWith(t, {}), 'app-a'), /lists no width/u);
});
