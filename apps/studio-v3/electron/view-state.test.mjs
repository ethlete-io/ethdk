import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { readViewState, writeViewState } from './view-state.mjs';

const folder = mkdtempSync(join(tmpdir(), 'studio-v3-view-'));
const path = join(folder, 'view.json');

after(() => rmSync(folder, { recursive: true, force: true }));

test('a project without a stored view reads back empty', async () => {
  assert.deepEqual(await readViewState(path, { project: '/p', productIds: ['a'] }), {
    productId: null,
    steps: {},
    zooms: {},
  });
});

test('product, step and zoom read back; zoom is kept per product and step', async () => {
  await writeViewState(path, {
    project: '/p',
    change: { productId: 'a', step: 'richtung', zoom: { scale: 0.24, tx: 10, ty: 20 } },
  });
  await writeViewState(path, {
    project: '/p',
    change: { productId: 'a', step: 'farben', zoom: { scale: 0.5, tx: 1, ty: 2 } },
  });

  assert.deepEqual(await readViewState(path, { project: '/p', productIds: ['a', 'b'] }), {
    productId: 'a',
    steps: { a: 'farben' },
    zooms: { 'a:richtung': { scale: 0.24, tx: 10, ty: 20 }, 'a:farben': { scale: 0.5, tx: 1, ty: 2 } },
  });
});

test('another project keeps its own view', async () => {
  await writeViewState(path, { project: '/q', change: { productId: 'b' } });

  assert.equal((await readViewState(path, { project: '/q', productIds: ['a', 'b'] })).productId, 'b');
  assert.equal((await readViewState(path, { project: '/p', productIds: ['a', 'b'] })).productId, 'a');
});

test('a product that no longer exists falls back, with its step and zoom', async () => {
  assert.deepEqual(await readViewState(path, { project: '/p', productIds: ['b'] }), {
    productId: null,
    steps: {},
    zooms: {},
  });
});

test('a damaged file, an unknown step and a broken zoom read as nothing', async () => {
  writeFileSync(path, '{ nope');
  assert.deepEqual(await readViewState(path, { project: '/p', productIds: ['a'] }), {
    productId: null,
    steps: {},
    zooms: {},
  });

  await writeViewState(path, {
    project: '/p',
    change: { productId: 'a', step: 'unknown', zoom: { scale: 1, tx: 0, ty: 0 } },
  });
  await writeViewState(path, {
    project: '/p',
    change: { productId: 'a', step: 'logo', zoom: { scale: 'x', tx: 0, ty: 0 } },
  });
  const view = await readViewState(path, { project: '/p', productIds: ['a'] });
  assert.deepEqual(view.zooms, {});
  assert.deepEqual(view.steps, { a: 'logo' });
});
