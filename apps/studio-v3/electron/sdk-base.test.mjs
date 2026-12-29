import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { baseOf, storeBase, storeBaseReporting } from './sdk-base.mjs';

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

test('concurrent base writes keep every choice and leave no temporary file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studio-v3-base-'));
  try {
    const ids = Array.from({ length: 12 }, (_, index) => `p${index}`);
    await Promise.all(ids.map((id, index) => storeBase(root, id, index % 2 ? 'sdk' : null)));
    for (const [index, id] of ids.entries()) assert.equal(await baseOf(root, id), index % 2 ? 'sdk' : null);
    assert.deepEqual((await readdir(root)).sort(), ['config.json']);
  } finally {
    await rm(root, { recursive: true });
  }
});

test('a failing early base write is reported without its error text', async (t) => {
  const logged = t.mock.method(console, 'error', () => undefined);
  const root = await mkdtemp(join(tmpdir(), 'studio-v3-base-fail-'));
  try {
    await mkdir(join(root, 'config.json'));
    const reported = [];
    await storeBaseReporting(root, 'a', 'sdk', (text) => reported.push(text));

    assert.deepEqual(reported, ['Das neue Produkt ist nicht fertig angelegt. Leg es noch einmal an.']);
    assert.match(logged.mock.calls[0].arguments[0], /EISDIR/u);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
