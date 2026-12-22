import assert from 'node:assert/strict';
import fsPromises, { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { writeAllAtomic } from './atomic-write.mjs';
import { composedPageJsonOf, usesOf } from './composed-page.mjs';
import { startPageFilesIn } from './page-files.mjs';
import { pageFilesOf } from './page.mjs';

test('a bare flag stays true when a quoted value contains the same attribute name', () => {
  assert.deepEqual(usesOf('<studio-use part="card" title="Example enabled=on" enabled empty=""></studio-use>'), [
    { part: 'card', props: { title: 'Example enabled=on', enabled: true, empty: '' } },
  ]);
});

test('a start-page read retries when a rolled-back swap restores identical metadata', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-v3-composed-page-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const files = pageFilesOf('start');
  await mkdir(join(folder, files.dir), { recursive: true });
  const pagePath = join(folder, files.page);
  const htmlPath = join(folder, files.html);
  const cssPath = join(folder, files.css);
  const free = { pageText: '{"free":true}\n', html: '<main>Free page</main>', css: 'main { width: 100%; }' };
  const shell = '<main><studio-use part="hero"></studio-use></main>';
  const freeEntries = [
    [htmlPath, free.html],
    [cssPath, free.css],
    [pagePath, free.pageText],
  ];
  await writeAllAtomic(freeEntries);

  const readFile = fsPromises.readFile;
  let rolledBack = false;
  const read = t.mock.method(fsPromises, 'readFile', async (path, ...options) => {
    if (path !== htmlPath || rolledBack) return readFile(path, ...options);
    rolledBack = true;
    await writeAllAtomic([
      [pagePath, composedPageJsonOf([], { pending: true })],
      [htmlPath, shell],
    ]);
    const html = await readFile(path, ...options);
    await writeAllAtomic(freeEntries);

    return html;
  });
  syncBuiltinESMExports();
  t.after(() => {
    read.mock.restore();
    syncBuiltinESMExports();
  });

  assert.deepEqual(await startPageFilesIn(folder, files), free);
  assert.equal(rolledBack, true);
});
