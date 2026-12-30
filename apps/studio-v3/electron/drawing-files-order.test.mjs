import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { holdDrawingPlace, placeStandOf } from './drawing-places.mjs';
import { PICKS, writeComponentPick } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';

const watchRemovals = (t, removed) => {
  const { rmSync } = fs;
  t.mock.method(fs, 'rmSync', (path, options) => {
    removed.push(path);
    rmSync(path, options);
  });
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
};

for (const one of PICKS)
  test(`${one.name}: a source that places a variant in a drawing goes before the files of that drawing`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-drawing-files-order-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    const { dir } = await writeComponentPick(product, one, { named: true });
    await startStateOf(product);
    const html = await readFile(join(product, 'pages/start/page.html'), 'utf8');
    const path = [{ file: 'pages/start/page.html', offset: html.lastIndexOf('<', html.indexOf('text="Allein"')) }];
    const place = { page: 'start', device: 'desktop', width: 320, path, stand: placeStandOf(product) };
    holdDrawingPlace(product, one.piece, place);
    const removed = [];
    watchRemovals(t, removed);
    await startStateOf(product);

    const paths = removed.map((file) => relative(product, file));
    const isAround = (file) => file.startsWith(`${dir}/nested.drawing.`);
    const isDrawing = (file) => file.startsWith(`components/${one.piece}/drawings/`);
    assert.ok(paths.some(isAround) && paths.some(isDrawing), paths.join('\n'));
    assert.ok(paths.findLastIndex(isAround) < paths.findIndex(isDrawing), paths.join('\n'));
  });
