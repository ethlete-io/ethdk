import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { createServer } from 'vite';
import { designMediaFileOf } from './design-media.mts';
import { productAssetsRoute } from './product-assets-route.mts';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>';

const togglerSource = `
const fs = require('node:fs');
const { parentPort, workerData } = require('node:worker_threads');
const { file, svg, stopAt } = workerData;
parentPort.postMessage('started');
while (Date.now() < stopAt) {
  fs.writeFileSync(file, svg);
  fs.rmSync(file, { force: true });
}
parentPort.postMessage('done');
`;

test('a design media file removed while Studio serves it answers 404 and the server stays up', async () => {
  const project = mkdtempSync(join(tmpdir(), 'design-media-'));
  const media = join(project, '.ethlete', 'design', 'tomflix', 'sample-data', 'media');
  mkdirSync(media, { recursive: true });
  const file = join(media, 'outside.svg');
  const vite = await createServer({
    root: project,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, fs: { allow: [project] }, watch: null },
    plugins: [productAssetsRoute({ project, sdk: null })],
  });
  const http = createHttpServer(vite.middlewares);
  await new Promise<void>((listening) => http.listen(0, '127.0.0.1', listening));
  const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}/@fs${file}?v=1`;

  try {
    const stopAt = Date.now() + 2000;
    const worker = new Worker(togglerSource, { eval: true, workerData: { file, svg: SVG, stopAt } });
    await new Promise((started) => worker.once('message', started));
    const finished = new Promise((done) => worker.once('message', done));
    const statuses = new Map<number, number>();

    while (Date.now() < stopAt) {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      await response.arrayBuffer();
      statuses.set(response.status, (statuses.get(response.status) ?? 0) + 1);
    }

    await finished;
    await worker.terminate();
    writeFileSync(file, SVG);
    const served = await fetch(url);

    assert.deepEqual(
      [...statuses.keys()].filter((status) => status !== 200 && status !== 404),
      [],
      JSON.stringify([...statuses]),
    );
    assert.ok(statuses.get(404), `no read hit a removed file: ${JSON.stringify([...statuses])}`);
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('content-type'), 'image/svg+xml');
    assert.equal(await served.text(), SVG);
  } finally {
    await new Promise((closed) => http.close(closed));
    await vite.close();
    rmSync(project, { recursive: true, force: true });
  }
});

test('only a plain /@fs GET of a media file inside a design root is served from the design folders', () => {
  const root = '/p/.ethlete/design';

  assert.equal(designMediaFileOf('/@fs/p/.ethlete/design/a/assets/x%20y.png?v=3', [root]), `${root}/a/assets/x y.png`);
  assert.equal(designMediaFileOf('/@fs/p/.ethlete/design/a/assets/x.svg?import', [root]), null);
  assert.equal(designMediaFileOf('/@fs/p/.ethlete/design/a/x.ts', [root]), null);
  assert.equal(designMediaFileOf('/@fs/p/other/x.png', [root]), null);
  assert.equal(designMediaFileOf('/@fs/p/.ethlete/design/../../etc/x.png', [root]), null);
});
