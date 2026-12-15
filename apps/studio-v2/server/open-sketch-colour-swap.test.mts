import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { placeholderEditsOf } from '../agent/commands/work.mjs';
import { notesOf, partHashOf, readJson, writeFileMaking, type SketchJson } from './sketch-actions.mts';
import { DIRECTION_ENTRY } from './sketch-store.mts';

const product = 'hoerbar';
const startseiteBefore =
  '<div class="min-h-[844px] bg-[var(--studio-placeholder-background,var(--et-surface-background))] text-[var(--studio-placeholder-text,var(--et-surface-text))]">';
const startseiteAfter = '<div class="min-h-[844px] bg-[var(--et-surface-background)] text-[var(--et-surface-text)]">';
const readyAt = '2026-12-15T07:27:00.000Z';

const setup = (t: TestContext) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-open-sketch-colours-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const productDir = join(designRoot, product);
  const sketch = join(productDir, 'sketches', 'pages-startseite');
  const metadata = join(sketch, 'sketch.json');
  const direction = join(sketch, 'b', DIRECTION_ENTRY);
  const wait = () => placeholderEditsOf({ designRoot, product });
  const mergeColours = () => {
    writeFileMaking(join(productDir, 'foundations', 'colors', DIRECTION_ENTRY), 'export const colorThemes = [];');
    writeFileMaking(join(productDir, 'merged.json'), JSON.stringify({ 'foundations/colors': { variant: 'a' } }));
  };

  writeFileMaking(direction, startseiteBefore);
  return { designRoot, productDir, sketch, metadata, direction, wait, mergeColours };
};

test('wait swaps the hoerbar-14 Startseite b colour classes after the colour merge', async (t) => {
  const { designRoot, sketch, metadata, direction, wait, mergeColours } = setup(t);
  const otherDirection = join(sketch, 'a', 'template.html');
  const shared = join(sketch, 'shared', 'styles', 'colours.css');
  const snapshot = join(sketch, 'b.before', DIRECTION_ENTRY);
  const manual = 'var(--studio-placeholder-accent, var(--et-surface-border))';
  writeFileMaking(metadata, JSON.stringify({ target: 'pages/startseite', status: 'in progress' }));
  writeFileMaking(otherDirection, startseiteBefore);
  writeFileMaking(shared, `p { color: var(--studio-placeholder-text); border-color: ${manual}; }`);
  writeFileMaking(snapshot, startseiteBefore);

  assert.deepEqual(await wait(), []);
  assert.equal(readFileSync(direction, 'utf8'), startseiteBefore);

  mergeColours();
  assert.deepEqual(await wait(), []);
  assert.equal(readFileSync(direction, 'utf8'), startseiteAfter);
  assert.equal(readFileSync(otherDirection, 'utf8'), startseiteAfter);
  assert.equal(readFileSync(shared, 'utf8'), `p { color: var(--et-surface-text); border-color: ${manual}; }`);
  assert.equal(readFileSync(snapshot, 'utf8'), startseiteBefore);
  assert.deepEqual(notesOf(designRoot, product), []);
});

test('wait keeps a ready direction ready and updates its untouched copy hash', async (t) => {
  const { sketch, metadata, direction, wait, mergeColours } = setup(t);
  const copy = join(sketch, 'b');
  utimesSync(direction, new Date(readyAt), new Date(readyAt));
  const copyHash = partHashOf(copy);
  writeFileMaking(
    metadata,
    JSON.stringify({ target: 'pages/startseite', status: 'ready', readyAt, variantInfo: { b: { copyHash } } }),
  );

  mergeColours();
  assert.deepEqual(await wait(), []);
  const result = readJson<SketchJson & { readyAt: string }>(metadata);
  assert.equal(result.status, 'ready');
  assert.ok(statSync(direction).mtimeMs <= Date.parse(result.readyAt));
  assert.notEqual(result.variantInfo?.['b']?.copyHash, copyHash);
  assert.equal(result.variantInfo?.['b']?.copyHash, partHashOf(copy));
  assert.deepEqual(await wait(), []);
  assert.deepEqual(readJson(metadata), result);
});

test('wait swaps the open edit of a merged part without adding a note for the resolved role', async (t) => {
  const { designRoot, productDir, metadata, direction, wait, mergeColours } = setup(t);
  const part = 'pages/startseite';
  const mergedFile = join(productDir, 'merged.json');
  const mergedDirection = join(productDir, part, DIRECTION_ENTRY);
  const source = "@Component({ styles: 'p { color: var(--studio-placeholder-text, var(--et-surface-text)); }' })";
  writeFileMaking(mergedDirection, source);
  writeFileMaking(metadata, JSON.stringify({ target: part, status: 'in progress', change: { part, notes: [] } }));
  mergeColours();
  writeFileMaking(mergedFile, JSON.stringify({ ...readJson(mergedFile), [part]: { variant: 'b' } }));

  assert.deepEqual(await wait(), []);
  assert.equal(readFileSync(direction, 'utf8'), startseiteAfter);
  assert.equal(readFileSync(mergedDirection, 'utf8'), source);
  assert.deepEqual(notesOf(designRoot, product), []);
});

test('wait never treats a hand edit after ready as a ready or untouched copy', async (t) => {
  const { metadata, direction, wait, mergeColours } = setup(t);
  writeFileMaking(
    metadata,
    JSON.stringify({ target: 'pages/startseite', status: 'ready', readyAt, variantInfo: { b: { copyHash: 'old' } } }),
  );
  utimesSync(direction, new Date(), new Date());

  mergeColours();
  assert.deepEqual(await wait(), []);
  assert.equal(readFileSync(direction, 'utf8'), startseiteAfter);
  const result = readJson<SketchJson & { readyAt: string }>(metadata);
  assert.equal(result.readyAt, readyAt);
  assert.equal(result.variantInfo?.['b']?.copyHash, 'old');
});
