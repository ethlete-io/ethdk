import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { type Pixels, pixelsOfPng, samePixels } from './picture-compare.mts';

const chunk = (type: string, body: Buffer) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length);

  return Buffer.concat([length, Buffer.from(type, 'latin1'), body, Buffer.alloc(4)]);
};

const pngOf = (width: number, channels: 3 | 4, rows: { filter: number; bytes: number[] }[]) => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(rows.length, 4);
  header[8] = 8;
  header[9] = channels === 4 ? 6 : 2;
  const raw = Buffer.from(rows.flatMap(({ filter, bytes }) => [filter, ...bytes]));

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

test('decodes every row filter to the same RGBA pixels', () => {
  const plain = pngOf(2, 4, [
    { filter: 0, bytes: [10, 20, 30, 255, 40, 50, 60, 255] },
    { filter: 0, bytes: [15, 25, 35, 255, 45, 55, 65, 255] },
  ]);
  const filtered = pngOf(2, 4, [
    { filter: 1, bytes: [10, 20, 30, 255, 30, 30, 30, 0] },
    { filter: 2, bytes: [5, 5, 5, 0, 5, 5, 5, 0] },
  ]);
  const averaged = pngOf(2, 4, [
    { filter: 0, bytes: [10, 20, 30, 255, 40, 50, 60, 255] },
    { filter: 3, bytes: [10, 15, 20, 128, 18, 18, 18, 0] },
  ]);
  const paeth = pngOf(2, 4, [
    { filter: 0, bytes: [10, 20, 30, 255, 40, 50, 60, 255] },
    { filter: 4, bytes: [5, 5, 5, 0, 5, 5, 5, 0] },
  ]);

  const expected = pixelsOfPng(plain);
  assert.deepEqual([...expected.data.subarray(8)], [15, 25, 35, 255, 45, 55, 65, 255]);
  for (const png of [filtered, averaged, paeth]) assert.deepEqual(pixelsOfPng(png), expected);
});

test('decodes RGB to opaque RGBA', () => {
  const pixels = pixelsOfPng(pngOf(1, 3, [{ filter: 0, bytes: [1, 2, 3] }]));

  assert.deepEqual([...pixels.data], [1, 2, 3, 255]);
});

test('pictures of the same pixels compare unchanged even when their PNG bytes differ', () => {
  const plain = pngOf(2, 4, [{ filter: 0, bytes: [10, 20, 30, 255, 40, 50, 60, 255] }]);
  const filtered = pngOf(2, 4, [{ filter: 1, bytes: [10, 20, 30, 255, 30, 30, 30, 0] }]);

  assert.notDeepEqual(plain, filtered);
  assert.equal(samePixels(pixelsOfPng(plain), pixelsOfPng(filtered)), true);
});

test('a visible colour step or another size compares changed', () => {
  const base = { width: 1, height: 1, data: new Uint8Array([100, 100, 100, 255]) };

  assert.equal(samePixels(base, { ...base, data: new Uint8Array([102, 98, 100, 255]) }), true);
  assert.equal(samePixels(base, { ...base, data: new Uint8Array([110, 100, 100, 255]) }), false);
  assert.equal(samePixels(base, { width: 2, height: 1, data: new Uint8Array(8) }), false);
});

const rebuildShot = (name: string) =>
  pixelsOfPng(readFileSync(new URL(`./__fixtures__/rebuild-anti-aliasing/${name}.png`, import.meta.url)));

test('a rebuild pair that differs only in edge anti-aliasing compares unchanged', () => {
  for (const name of ['transparent-focus-visible', 'icon-transparent-hover']) {
    const before = rebuildShot(`${name}-before`);
    const after = rebuildShot(`${name}-after`);

    assert.equal(samePixels(before, before), true);
    assert.equal(samePixels(before, after), true, name);
  }
});

test('a round focus ring whose curve moved by a fraction of a pixel compares unchanged', () => {
  for (const name of ['icon-filled-focus-visible', 'icon-tonal-focus-visible'])
    assert.equal(samePixels(rebuildShot(`${name}-before`), rebuildShot(`${name}-after`)), true, name);
});

test('a whole edge shifted by one pixel compares changed', () => {
  const before = rebuildShot('transparent-focus-visible-before');
  const widened: Pixels = { ...before, data: new Uint8Array(before.data) };
  const middle = Math.floor(before.width / 2);

  for (let y = 0; y < before.height; y++)
    for (let x = before.width - 1; x > middle; x--) {
      const from = (y * before.width + x - 1) * 4;
      widened.data.set(before.data.subarray(from, from + 4), (y * before.width + x) * 4);
    }

  assert.equal(samePixels(before, widened), false);
});
