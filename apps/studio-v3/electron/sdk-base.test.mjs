import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { baseOf, storeBase } from './sdk-base.mjs';

test('the base choice persists in config.json next to other entries', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studio-v3-base-'));
  try {
    assert.equal(await baseOf(root, 'a'), null);
    await writeFile(join(root, 'config.json'), JSON.stringify({ port: 1, products: { b: { x: 1 } } }));
    await storeBase(root, 'a', 'sdk');
    assert.equal(await baseOf(root, 'a'), 'sdk');
    const config = JSON.parse(await readFile(join(root, 'config.json'), 'utf8'));
    assert.equal(config.products.a.base, '@ethlete/components');
    assert.deepEqual(config.products.b, { x: 1 });
    assert.equal(config.port, 1);
    await storeBase(root, 'a', null);
    assert.equal(await baseOf(root, 'a'), null);
    assert.equal('base' in JSON.parse(await readFile(join(root, 'config.json'), 'utf8')).products.a, false);
    await assert.rejects(() => storeBase(root, 'a', 'x'));
  } finally {
    await rm(root, { recursive: true });
  }
});
