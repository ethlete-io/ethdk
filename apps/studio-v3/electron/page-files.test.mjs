import assert from 'node:assert/strict';
import fsPromises, { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { writeAllAtomic } from './atomic-write.mjs';
import { startPageFilesIn } from './page-files.mjs';
import { pageFilesOf } from './page.mjs';

const files = pageFilesOf('start');

const FIRST = { pageText: '{"free":true}\n', html: '<main>First page</main>', css: 'main { width: 100%; }' };
const SECOND = {
  pageText: '{"free":true,"split":true}\n',
  html: '<main><section data-section="hero">Second page</section></main>',
  css: 'main { width: 50%; }',
};

const startPageIn = async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-v3-page-files-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await mkdir(join(folder, files.dir), { recursive: true });
  const write = ({ pageText, html, css }) =>
    writeAllAtomic([
      [join(folder, files.html), html],
      [join(folder, files.css), css],
      [join(folder, files.page), pageText],
    ]);
  await write(FIRST);

  return { folder, write };
};

const onFirstHtmlRead = (t, folder, during) => {
  const readFile = fsPromises.readFile;
  let ran = false;
  const mocked = t.mock.method(fsPromises, 'readFile', async (path, ...options) => {
    if (path !== join(folder, files.html) || ran) return readFile(path, ...options);
    ran = true;

    return during(() => readFile(path, ...options));
  });
  syncBuiltinESMExports();
  t.after(() => {
    mocked.mock.restore();
    syncBuiltinESMExports();
  });

  return () => ran;
};

test('a read racing a page swap never pairs the old page.json with the new markup', async (t) => {
  const { folder, write } = await startPageIn(t);
  const swapped = onFirstHtmlRead(t, folder, async (read) => {
    await write(SECOND);

    return read();
  });

  assert.deepEqual(await startPageFilesIn(folder, files), SECOND);
  assert.equal(swapped(), true);
});

test('a start-page read retries when a rolled-back swap restores identical metadata', async (t) => {
  const { folder, write } = await startPageIn(t);
  const rolledBack = onFirstHtmlRead(t, folder, async (read) => {
    await write(SECOND);
    const html = await read();
    await write(FIRST);

    return html;
  });

  assert.deepEqual(await startPageFilesIn(folder, files), FIRST);
  assert.equal(rolledBack(), true);
});
