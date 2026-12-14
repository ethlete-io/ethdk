import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { Worker } from 'node:worker_threads';
import { radwerkAfterLogoMerge } from './__fixtures__/radwerk-2.mts';
import { tomflixWithGenreChipUsers } from './__fixtures__/tomflix-genre-chip-users.mts';
import { markUsersChecking } from './sketch-checking.mts';
import { SKETCH_CASES, takeSketchCases } from './sketch-recheck.mts';

const BASE = { 'b-narrow': 'chip teal', 'b-wide': 'chip teal' };

const sketchDirOf = (designRoot: string, sketch: string) => join(designRoot, 'tomflix', 'sketches', sketch);
const sketchJsonOf = (designRoot: string, sketch: string) =>
  JSON.parse(readFileSync(join(sketchDirOf(designRoot, sketch), 'sketch.json'), 'utf8'));

const checkingWatchlist = (t: TestContext, base: Record<string, string> | null = BASE) => {
  const designRoot = tomflixWithGenreChipUsers(t);

  if (base) assert.deepEqual(takeSketchCases(designRoot, 'tomflix', 'pages-watchlist', base), { kind: 'saved' });
  markUsersChecking(designRoot, 'tomflix', 'components/genre-chip');

  return designRoot;
};

test('a ready sketch saves its case fingerprints as its base', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);

  takeSketchCases(designRoot, 'tomflix', 'pages-watchlist', BASE);

  const saved = JSON.parse(readFileSync(join(sketchDirOf(designRoot, 'pages-watchlist'), SKETCH_CASES), 'utf8'));
  assert.deepEqual(saved, BASE);
});

test('a ready sketch with a case that does not render saves no base', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);

  const reply = takeSketchCases(designRoot, 'tomflix', 'pages-watchlist', { ...BASE, 'b-wide': null });

  assert.equal(reply.kind, 'ignored');
  assert.equal(existsSync(join(sketchDirOf(designRoot, 'pages-watchlist'), SKETCH_CASES)), false);
});

test('a checking sketch whose cases render equal goes back to ready by itself', (t) => {
  const designRoot = checkingWatchlist(t);

  const reply = takeSketchCases(designRoot, 'tomflix', 'pages-watchlist', BASE);

  assert.equal(reply.kind, 'rechecked');
  assert.equal(sketchJsonOf(designRoot, 'pages-watchlist').status, 'ready');
});

test('a changed case keeps the sketch checking and names the changed case', (t) => {
  const designRoot = checkingWatchlist(t);

  takeSketchCases(designRoot, 'tomflix', 'pages-watchlist', { ...BASE, 'b-wide': 'chip amber' });

  const json = sketchJsonOf(designRoot, 'pages-watchlist');
  assert.equal(json.status, 'checking');
  assert.deepEqual([json.recheck.changed, json.recheck.unresolved], [['b-wide'], []]);
});

test('a case that does not render keeps the sketch checking as unresolved, never ready', (t) => {
  const designRoot = checkingWatchlist(t);

  takeSketchCases(designRoot, 'tomflix', 'pages-watchlist', { ...BASE, 'b-narrow': null });

  const json = sketchJsonOf(designRoot, 'pages-watchlist');
  assert.equal(json.status, 'checking');
  assert.deepEqual([json.recheck.changed, json.recheck.unresolved], [[], ['b-narrow']]);
});

test('a checking sketch without a saved base stays checking with every rendered case changed', (t) => {
  const designRoot = checkingWatchlist(t, null);

  takeSketchCases(designRoot, 'tomflix', 'pages-watchlist', { ...BASE, 'b-narrow': null });

  const json = sketchJsonOf(designRoot, 'pages-watchlist');
  assert.equal(json.status, 'checking');
  assert.deepEqual([json.recheck.changed, json.recheck.unresolved], [['b-wide'], ['b-narrow']]);
});

test('a page whose ready base Studio never saved does not count its rendered cases as no longer rendering', (t) => {
  const { designRoot, product, sketch } = radwerkAfterLogoMerge(t);

  takeSketchCases(designRoot, product, sketch, {
    'orders=alle orders@390': 'auftraege phone',
    'orders=alle orders@1440': 'auftraege desktop',
  });

  const json = JSON.parse(readFileSync(join(designRoot, product, 'sketches', sketch, 'sketch.json'), 'utf8'));
  assert.equal(json.status, 'checking');
  assert.deepEqual(json.recheck.unresolved, []);
});

test('a sketch that is neither ready nor checking is left as it is', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);
  const before = sketchJsonOf(designRoot, 'components-genre-filter');

  const reply = takeSketchCases(designRoot, 'tomflix', 'components-genre-filter', BASE);

  assert.equal(reply.kind, 'ignored');
  assert.deepEqual(sketchJsonOf(designRoot, 'components-genre-filter'), before);
});

test('the same recheck twice leaves sketch.json untouched, so a reload cannot loop', (t) => {
  const designRoot = checkingWatchlist(t);
  const changed = { ...BASE, 'b-wide': 'chip amber' };

  takeSketchCases(designRoot, 'tomflix', 'pages-watchlist', changed);
  const first = readFileSync(join(sketchDirOf(designRoot, 'pages-watchlist'), 'sketch.json'), 'utf8');
  takeSketchCases(designRoot, 'tomflix', 'pages-watchlist', changed);

  assert.equal(readFileSync(join(sketchDirOf(designRoot, 'pages-watchlist'), 'sketch.json'), 'utf8'), first);
});

test('an adapted sketch keeps its recheck until the user has seen the adaptation', (t) => {
  const designRoot = checkingWatchlist(t);
  takeSketchCases(designRoot, 'tomflix', 'pages-watchlist', { ...BASE, 'b-wide': 'chip amber' });
  const file = join(sketchDirOf(designRoot, 'pages-watchlist'), 'sketch.json');
  const json = sketchJsonOf(designRoot, 'pages-watchlist');
  writeFileSync(file, JSON.stringify({ ...json, recheck: { ...json.recheck, adaptedAt: '2026-12-09T12:00:00.000Z' } }));

  takeSketchCases(designRoot, 'tomflix', 'pages-watchlist', BASE);

  assert.equal(sketchJsonOf(designRoot, 'pages-watchlist').status, 'checking');
});

test('a reader polling sketch.json during a recheck never sees a half-written file', async (t) => {
  const designRoot = checkingWatchlist(t);
  const file = join(sketchDirOf(designRoot, 'pages-watchlist'), 'sketch.json');
  writeFileSync(
    file,
    JSON.stringify({ ...sketchJsonOf(designRoot, 'pages-watchlist'), padding: 'x'.repeat(8_000_000) }),
  );
  const reader = new Worker(
    `const { readFileSync } = require('node:fs');
     const { parentPort, workerData } = require('node:worker_threads');
     let stop = false; let broken = 0;
     parentPort.on('message', () => { stop = true; });
     const poll = () => {
       for (let i = 0; i < 20; i++) {
         try { JSON.parse(readFileSync(workerData, 'utf8')); } catch { broken++; }
       }
       if (stop) parentPort.postMessage(broken); else setImmediate(poll);
     };
     poll();`,
    { eval: true, workerData: file },
  );

  for (let round = 0; round < 30; round++)
    takeSketchCases(designRoot, 'tomflix', 'pages-watchlist', {
      ...BASE,
      [round % 2 ? 'b-narrow' : 'b-wide']: 'chip amber',
    });

  const broken = await new Promise<number>((resolve) => {
    reader.once('message', resolve);
    reader.postMessage('stop');
  });
  await reader.terminate();
  assert.equal(broken, 0);
});
