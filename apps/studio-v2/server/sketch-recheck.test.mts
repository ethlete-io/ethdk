import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { deflateSync } from 'node:zlib';
import { tomflixWithGenreChipUsers } from './__fixtures__/tomflix-genre-chip-users.mts';
import { markUsersChecking } from './sketch-checking.mts';
import { recheckSketch } from './sketch-recheck.mts';

const chunk = (type: string, body: Buffer) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length);

  return Buffer.concat([length, Buffer.from(type, 'latin1'), body, Buffer.alloc(4)]);
};

const pngOf = (red: number) => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from([0, red, 0, 0, 255]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

const CASES = ['b-narrow', 'b-wide'];
const BEFORE = { 'b-narrow': pngOf(10), 'b-wide': pngOf(10) };

const checkingWatchlist = (t: TestContext) => {
  const designRoot = tomflixWithGenreChipUsers(t);

  markUsersChecking(designRoot, 'tomflix', 'components/genre-chip');

  return designRoot;
};

const sketchJsonOf = (designRoot: string, sketch: string) =>
  JSON.parse(readFileSync(join(designRoot, 'tomflix', 'sketches', sketch, 'sketch.json'), 'utf8'));

test('a checking sketch whose cases render pixel-equal goes back to ready by itself', async (t) => {
  const designRoot = checkingWatchlist(t);

  const recheck = await recheckSketch(designRoot, 'tomflix', 'pages-watchlist', {
    cases: CASES,
    render: () => pngOf(11),
    before: BEFORE,
  });

  assert.deepEqual([recheck?.changed, recheck?.unresolved], [[], []]);
  assert.equal(sketchJsonOf(designRoot, 'pages-watchlist').status, 'ready');
});

test('a changed case keeps the sketch checking and names the changed case', async (t) => {
  const designRoot = checkingWatchlist(t);

  await recheckSketch(designRoot, 'tomflix', 'pages-watchlist', {
    cases: CASES,
    render: (caseId) => (caseId === 'b-wide' ? pngOf(200) : pngOf(10)),
    before: BEFORE,
  });

  const json = sketchJsonOf(designRoot, 'pages-watchlist');

  assert.equal(json.status, 'checking');
  assert.deepEqual([json.recheck.changed, json.recheck.unresolved], [['b-wide'], []]);
});

test('a failing render keeps the sketch checking and marks the case unresolved, never ready', async (t) => {
  const designRoot = checkingWatchlist(t);

  await recheckSketch(designRoot, 'tomflix', 'pages-watchlist', {
    cases: CASES,
    render: (caseId) => {
      if (caseId === 'b-narrow') throw new Error('render failed');

      return pngOf(10);
    },
    before: BEFORE,
  });

  const json = sketchJsonOf(designRoot, 'pages-watchlist');

  assert.equal(json.status, 'checking');
  assert.deepEqual([json.recheck.changed, json.recheck.unresolved], [[], ['b-narrow']]);
});

test('a sketch that is not checking is left as it is', async (t) => {
  const designRoot = checkingWatchlist(t);

  const recheck = await recheckSketch(designRoot, 'tomflix', 'pages-start', {
    cases: CASES,
    render: () => pngOf(200),
    before: BEFORE,
  });

  assert.equal(recheck, null);
  assert.equal(sketchJsonOf(designRoot, 'pages-start').status, 'ready');
  assert.equal(sketchJsonOf(designRoot, 'pages-start').recheck, undefined);
});
