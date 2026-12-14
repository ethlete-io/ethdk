import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { markUsersChecking } from './sketch-checking.mts';
import { takeSketchCases } from './sketch-recheck.mts';

const hoerbar11PagesStart = readFileSync(
  new URL('./__fixtures__/hoerbar-11-pages-start.direction.component.ts.txt', import.meta.url),
  'utf8',
);

const themedSource = `import { Component } from '@angular/core';
@Component({ selector: 'et-hoerbar-episode', template: '<main></main>', styles: \`:host { background: var(--et-surface-background); }\` })
export class Episode {}
`;

const productWith = (t: TestContext, sketches: Record<string, { target: string; status: string; source: string }>) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-fixed-colours-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));

  for (const [sketch, { target, status, source }] of Object.entries(sketches)) {
    const dir = join(designRoot, 'hoerbar', 'sketches', sketch);
    mkdirSync(join(dir, 'a'), { recursive: true });
    writeFileSync(
      join(dir, 'sketch.json'),
      JSON.stringify({ target, status, direction: { variant: 'a', decidedAt: '2026-12-14T16:47:02Z' } }),
    );
    writeFileSync(join(dir, 'a', 'direction.component.ts'), source);
  }
  writeFileSync(join(designRoot, 'hoerbar', 'merged.json'), '{}');

  return designRoot;
};

const statusOf = (designRoot: string, sketch: string) =>
  JSON.parse(readFileSync(join(designRoot, 'hoerbar', 'sketches', sketch, 'sketch.json'), 'utf8')).status;

test('merging the colours sets a ready page that still draws hex colours to checking (hoerbar-11 pages/start)', (t) => {
  const designRoot = productWith(t, {
    'pages-start': { target: 'pages/start', status: 'ready', source: hoerbar11PagesStart },
    'pages-episode': { target: 'pages/episode', status: 'ready', source: themedSource },
  });

  assert.deepEqual(markUsersChecking(designRoot, 'hoerbar', 'foundations/colors'), ['pages-start']);
  assert.equal(statusOf(designRoot, 'pages-start'), 'checking');
  assert.equal(statusOf(designRoot, 'pages-episode'), 'ready');
});

test('merging another part leaves a ready page with hex colours ready, and the colours merge skips foundations', (t) => {
  const designRoot = productWith(t, {
    'pages-start': { target: 'pages/start', status: 'ready', source: hoerbar11PagesStart },
    'foundations-logo': { target: 'foundations/logo', status: 'ready', source: hoerbar11PagesStart },
  });

  assert.deepEqual(markUsersChecking(designRoot, 'hoerbar', 'foundations/typography'), []);
  assert.equal(statusOf(designRoot, 'pages-start'), 'ready');
  assert.deepEqual(markUsersChecking(designRoot, 'hoerbar', 'foundations/colors'), ['pages-start']);
  assert.equal(statusOf(designRoot, 'foundations-logo'), 'ready');
});

test('an unchanged picture keeps the hoerbar-11 start page checking while it draws hex colours after the colours merge', (t) => {
  const designRoot = productWith(t, {
    'pages-start': { target: 'pages/start', status: 'ready', source: hoerbar11PagesStart },
    'pages-episode': { target: 'pages/episode', status: 'ready', source: themedSource },
  });
  for (const sketch of ['pages-start', 'pages-episode'])
    writeFileSync(join(designRoot, 'hoerbar', 'sketches', sketch, 'case-fingerprints.json'), '{"phone":"x"}');
  markUsersChecking(designRoot, 'hoerbar', 'foundations/colors');

  const reply = takeSketchCases(designRoot, 'hoerbar', 'pages-start', { phone: 'x' });

  assert.equal(statusOf(designRoot, 'pages-start'), 'checking');
  assert.deepEqual(reply.kind === 'rechecked' && reply.recheck.fixedColours, ['#fff8f0', '#1e1b2e', '#b23a24']);
});
