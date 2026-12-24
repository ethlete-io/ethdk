import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { readViewState, writeViewState } from './view-state.mjs';
import { zoomKeyOf } from '../src/app/view-key.ts';

const folder = mkdtempSync(join(tmpdir(), 'studio-v3-view-'));
const path = join(folder, 'view.json');

after(() => rmSync(folder, { recursive: true, force: true }));

test('a project without a stored view reads back empty', async () => {
  assert.deepEqual(await readViewState(path, { project: '/p', productIds: ['a'] }), {
    productId: null,
    steps: {},
    zooms: {},
    sections: {},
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
    sections: {},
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
    sections: {},
  });
});

test('a damaged file, an unknown step and a broken zoom read as nothing', async () => {
  writeFileSync(path, '{ nope');
  assert.deepEqual(await readViewState(path, { project: '/p', productIds: ['a'] }), {
    productId: null,
    steps: {},
    zooms: {},
    sections: {},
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

test('zoom is kept per page; a key without a page is the start page, and both key builders agree', async () => {
  const mjs = await import('./view-state.mjs');
  assert.equal(
    mjs.zoomKeyOf({ productId: 'a', step: 'startseite', pageId: 'bibliothek' }),
    zoomKeyOf({ productId: 'a', step: 'startseite', pageId: 'bibliothek' }),
  );
  assert.equal(zoomKeyOf({ productId: 'a', step: 'startseite', pageId: 'start' }), 'a:startseite');
  assert.equal(zoomKeyOf({ productId: 'a', step: 'startseite', pageId: null }), 'a:startseite');

  const view = join(folder, 'pages.json');
  const zoom = (scale) => ({ scale, tx: 0, ty: 0 });
  await writeViewState(view, {
    project: '/p',
    change: { productId: 'a', step: 'startseite', pageId: 'start', zoom: zoom(1) },
  });
  await writeViewState(view, {
    project: '/p',
    change: { productId: 'a', step: 'startseite', pageId: 'bibliothek', zoom: zoom(0.5) },
  });

  assert.deepEqual((await readViewState(view, { project: '/p', productIds: ['a'] })).zooms, {
    'a:startseite': zoom(1),
    'a:startseite:bibliothek': zoom(0.5),
  });
});

test('the sections of the explorer keep height and folded state per product', async () => {
  const sections = join(folder, 'sections.json');
  const change = (productId, views) =>
    writeViewState(sections, { project: '/p', change: { productId, sections: views } });
  await change('a', { x: { height: 200 }, y: { height: 90, folded: true } });
  await change('b', { x: { folded: true } });
  await writeViewState(sections, { project: '/p', change: { productId: 'a', step: 'logo' } });
  await change('b', { x: { height: 'hoch', folded: false }, z: { height: 120 }, w: null });

  const view = await readViewState(sections, { project: '/p', productIds: ['a', 'b'] });
  assert.deepEqual(view.sections, {
    a: { x: { height: 200 }, y: { height: 90, folded: true } },
    b: { z: { height: 120 } },
  });
  assert.deepEqual((await readViewState(sections, { project: '/p', productIds: ['b'] })).sections, {
    b: { z: { height: 120 } },
  });
});
