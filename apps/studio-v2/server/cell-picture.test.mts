import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { cellPicturesOf, forgetStudioUrl, recordStudioUrl, studioUrlOf } from './cell-picture.mts';

const scratch = mkdtempSync(join(tmpdir(), 'cell-pictures-test-'));
const tempKey = process.platform === 'win32' ? 'TEMP' : 'TMPDIR';
const originalTemp = process.env[tempKey];

before(() => {
  process.env[tempKey] = scratch;
});

after(() => {
  if (originalTemp === undefined) delete process.env[tempKey];
  else process.env[tempKey] = originalTemp;
  rmSync(scratch, { recursive: true, force: true });
});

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

test('the next cell picture removes eight-day-old folders and keeps fresh folders', async (t) => {
  const designRoot = await servedCells(t, CROPPED_CELL);
  const pictureRoot = join(scratch, 'studio-v2-pictures');
  const staleFolder = join(pictureRoot, 'eight-days-old');
  const freshFolder = join(pictureRoot, 'fresh');
  mkdirSync(staleFolder, { recursive: true });
  mkdirSync(freshFolder);
  const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
  utimesSync(staleFolder, eightDaysAgo, eightDaysAgo);

  const { missing, pictures } = await cellPicturesOf(designRoot, 'blog', 'components-callout', ['a']);

  assert.equal(missing, null);
  assert.equal(pictures.length, 1);
  assert.equal(existsSync(staleFolder), false, 'the eight-day-old folder should be removed');
  assert.equal(existsSync(freshFolder), true, 'the fresh folder should remain');

  const firstPicture = pictures[0]?.file ?? '';
  const pictureFolder = dirname(firstPicture);
  utimesSync(pictureFolder, eightDaysAgo, eightDaysAgo);
  const reused = await cellPicturesOf(designRoot, 'blog', 'components-notice', ['a']);

  assert.equal(reused.missing, null);
  assert.equal(dirname(reused.pictures[0]?.file ?? ''), pictureFolder);
  assert.equal(existsSync(firstPicture), true, 'the reused folder should keep its existing picture');
  assert.ok(statSync(pictureFolder).mtimeMs > eightDaysAgo.getTime(), 'the reused folder should be refreshed');
});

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
