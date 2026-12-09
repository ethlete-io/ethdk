import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  awaitedBlocksOf,
  emptyDirectionSource,
  mergeSketch,
  readJson,
  type SketchJson,
  sketchDirOf,
  writeFileMaking,
} from './sketch-actions.mts';

const product = 'blog';

const designWith = (context: { after: (fn: () => void) => void }, sketches: Record<string, SketchJson>) => {
  const designRoot = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-awaited-blocks-')));
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));
  for (const [sketch, json] of Object.entries(sketches)) {
    const dir = sketchDirOf(designRoot, product, sketch);
    writeFileMaking(join(dir, 'sketch.json'), `${JSON.stringify(json, null, 2)}\n`);
    writeFileMaking(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource(`et-${sketch}-a`));
  }

  return designRoot;
};

const pickedPage = (blocks?: string[]): SketchJson => ({
  target: 'pages/article',
  createdAt: '2026-12-09T10:00:00.000Z',
  rounds: [{ key: 'r1' }],
  variantInfo: { a: { round: 'r1' } },
  direction: { variant: 'a', decidedAt: '2026-12-09T11:00:00.000Z' },
  ...(blocks ? { blocks } : {}),
});

const merge = (designRoot: string, sketch: string) =>
  mergeSketch({ designRoot, product, sketch, isRed: () => false, write: writeFileMaking });

// Tom 09.12.: right after the pick of a page, Mergen stays closed until the agent has made its sub-sketches.
test('a picked page does not merge before the agent made the sub-sketches of its blocks', (t) => {
  const designRoot = designWith(t, { 'pages-article': pickedPage(['components/article-hero']) });

  assert.deepEqual(awaitedBlocksOf(designRoot, product, 'pages-article', pickedPage(['components/article-hero'])), {
    blocks: ['components/article-hero'],
  });
  assert.deepEqual(merge(designRoot, 'pages-article'), {
    ok: false,
    reason: 'Wartet auf Unterskizzen: components/article-hero.',
  });
});

test('a picked page without named blocks waits until it has a sub-sketch', (t) => {
  const designRoot = designWith(t, { 'pages-article': pickedPage() });

  assert.deepEqual(merge(designRoot, 'pages-article'), {
    ok: false,
    reason: 'Wartet auf Unterskizzen: der Agent benennt die Blöcke der Seite.',
  });
});

test('once the sub-sketch exists the page waits for its merge, not for the agent', (t) => {
  const designRoot = designWith(t, {
    'pages-article': pickedPage(['components/article-hero']),
    'components-article-hero': {
      target: 'components/article-hero',
      createdAt: '2026-12-09T11:01:00.000Z',
      parent: { sketch: 'pages-article', direction: 'a' },
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
    },
  });
  const page = readJson<SketchJson>(join(sketchDirOf(designRoot, product, 'pages-article'), 'sketch.json'));

  assert.equal(awaitedBlocksOf(designRoot, product, 'pages-article', page), null);
  assert.deepEqual(merge(designRoot, 'pages-article'), {
    ok: false,
    reason: 'Erst die Teile mergen: components/article-hero.',
  });
});
