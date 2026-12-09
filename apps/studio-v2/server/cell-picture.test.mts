import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { cellPicturesOf, forgetStudioUrl, recordStudioUrl, studioUrlOf } from './cell-picture.mts';

test('a Studio that vite binds to ::1 only answers at its recorded URL', async (t) => {
  const server = createServer((_, reply) => reply.end());
  await new Promise<void>((done) => server.listen(0, '::1', done));
  t.after(() => server.close());

  const answer = await fetch(studioUrlOf(server.address() as AddressInfo), { method: 'HEAD' });

  assert.equal(answer.status, 200);
});

const CROPPED_CELL = `<!doctype html><body style="margin:0">
<section data-round>
  <et-direction-cell data-direction="a" style="display:block;padding:24px">
    <div data-part-crop style="overflow:clip;width:320px;height:90px">
      <div data-sk-frame style="width:1440px;height:1900px;margin-top:-600px;background:#eee">
        <div data-direction-root><div style="height:90px;margin-top:600px;background:#36c">Callout</div></div>
      </div>
    </div>
  </et-direction-cell>
</section>`;

test('the picture of a cell that crops its page user is the crop, not the page behind it', async (t) => {
  const server = createServer((_, reply) => reply.setHeader('content-type', 'text/html').end(CROPPED_CELL));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const designRoot = mkdtempSync(join(tmpdir(), 'cell-picture-'));
  t.after(() => {
    server.close();
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
  });
  recordStudioUrl(designRoot, server.address());

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'blog',
    'components-callout',
    ['a'],
    designRoot,
    [],
    10000,
  );

  assert.equal(missing, null);
  const png = readFileSync(pictures[0]?.file ?? '');
  assert.deepEqual({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }, { width: 320, height: 90 });
});
