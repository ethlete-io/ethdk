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

const servedCells = async (t: { after: (fn: () => void) => void }, html: string) => {
  const server = createServer((_, reply) => reply.setHeader('content-type', 'text/html').end(html));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const designRoot = mkdtempSync(join(tmpdir(), 'cell-picture-'));
  t.after(() => {
    server.close();
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
  });
  recordStudioUrl(designRoot, server.address());
  return designRoot;
};

const LOADING_CELL = (direction: string, rendersAfter: number | null) => `
  <et-direction-cell data-direction="${direction}" style="display:block">
    <div data-sk-frame style="display:inline-block">
      <p data-cell-loading style="margin:0;width:240px;height:40px">Lädt …</p>
    </div>
  </et-direction-cell>
  ${
    rendersAfter === null
      ? ''
      : `<script>setTimeout(() => {
    document.querySelector('[data-direction="${direction}"] [data-sk-frame]').innerHTML =
      '<div data-direction-root><div style="width:300px;height:120px;background:#36c">Hero</div></div>';
  }, ${rendersAfter});</script>`
  }`;

test('the picture of a cell that is still loading waits for the drawing', async (t) => {
  const designRoot = await servedCells(
    t,
    `<!doctype html><body><section data-round>${LOADING_CELL('a', 800)}</section>`,
  );

  const { pictures, missing } = await cellPicturesOf(
    designRoot,
    'blog',
    'components-hero',
    ['a'],
    designRoot,
    [],
    10000,
  );

  assert.equal(missing, null);
  const png = readFileSync(pictures[0]?.file ?? '');
  assert.deepEqual({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }, { width: 300, height: 120 });
});

test('a cell that never finishes loading is named and the other cells still get their picture', async (t) => {
  const designRoot = await servedCells(
    t,
    `<!doctype html><body><section data-round>${LOADING_CELL('a', null)}${LOADING_CELL('b', 0)}</section>`,
  );

  const { pictures, unshown, missing } = await cellPicturesOf(
    designRoot,
    'blog',
    'components-hero',
    ['a', 'b'],
    designRoot,
    [],
    1500,
  );

  assert.equal(missing, null);
  assert.deepEqual(
    pictures.map(({ direction }) => direction),
    ['b'],
  );
  assert.deepEqual(unshown, [{ direction: 'a', width: null, reason: 'the cell did not finish loading within 1.5 s' }]);
});
