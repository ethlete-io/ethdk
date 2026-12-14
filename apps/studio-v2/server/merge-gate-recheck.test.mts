import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { radwerkWithReadyBookingPage } from './__fixtures__/radwerk-1.mts';
import { mergeSketch, writeFileMaking } from './sketch-actions.mts';
import { markAdaptationSeen, markUsersChecking } from './sketch-checking.mts';
import { markReady } from './sketch-ready.mts';
import { takeSketchCases } from './sketch-recheck.mts';

const PRODUCT = 'radwerk';
const SKETCH = 'pages-termin-buchen';
const BASE = { 'a phone 390': 'page 1', 'a desktop 1440': 'page 2' };

type Render = 'equal' | 'changed' | 'unrendered' | 'none';

const merge = (designRoot: string) => {
  const result = mergeSketch({
    designRoot,
    product: PRODUCT,
    sketch: SKETCH,
    isRed: () => false,
    write: writeFileMaking,
  });

  return result.ok ? 'merged' : `refused: ${result.reason}`;
};

const agentReady = (designRoot: string) =>
  markReady({
    designRoot,
    product: PRODUCT,
    sketch: SKETCH,
    compileErrorOf: () => null,
    layoutOf: () => [],
    switchFailuresOf: () => [],
    typeErrorsOf: () => new Map<string, string>(),
    templateCheckOf: () => ({ errors: new Map<string, string[]>(), unusedImports: new Map<string, string[]>() }),
    themeVars: { defined: new Set<string>(), channels: new Set<string>() },
    write: writeFileMaking,
  });

const studioRenders = (designRoot: string, render: Render) => {
  if (render === 'none') return;
  const fingerprints = {
    equal: BASE,
    changed: { ...BASE, 'a phone 390': 'page 1 new header' },
    unrendered: { ...BASE, 'a phone 390': null },
  }[render];
  takeSketchCases(designRoot, PRODUCT, SKETCH, fingerprints);
};

/**
 * Rehearsal radwerk-1 05:57:45-05:58:17: the user merges components/site-header, which pages-termin-buchen uses;
 * Studio renders the page again; the designer runs ready without a code change; the user merges.
 * Returns each merge attempt's result, and whether the sketch had to be seen.
 */
const playBookingPage = (t: TestContext, render: Render) => {
  const designRoot = radwerkWithReadyBookingPage(t);
  studioRenders(designRoot, 'equal');
  markUsersChecking(designRoot, PRODUCT, 'components/site-header');

  const afterSiteHeaderMerge = merge(designRoot);
  studioRenders(designRoot, render);
  const afterRender = merge(designRoot);
  const ready = agentReady(designRoot).ok;
  const afterAgentReady = merge(designRoot);
  const seen = markAdaptationSeen(designRoot, PRODUCT, SKETCH).ok;
  const afterSeen = merge(designRoot);

  return { afterSiteHeaderMerge, afterRender, ready, afterAgentReady, seen, afterSeen };
};

const statusOf = (designRoot: string) =>
  JSON.parse(readFileSync(join(designRoot, PRODUCT, 'sketches', SKETCH, 'sketch.json'), 'utf8')).status;

const LOCKED_RENDERS = ['changed', 'unrendered', 'none'] as const;

test('radwerk-1: a re-render that finds no change sets the booking page ready, so it merges without Gesehen', (t) => {
  const designRoot = radwerkWithReadyBookingPage(t);
  studioRenders(designRoot, 'equal');
  markUsersChecking(designRoot, PRODUCT, 'components/site-header');
  studioRenders(designRoot, 'equal');

  assert.equal(statusOf(designRoot), 'ready');
  assert.equal(merge(designRoot), 'merged');
});

for (const render of LOCKED_RENDERS) {
  test(`radwerk-1 S14: with render ${render} the booking page stays locked until Gesehen`, (t) => {
    const played = playBookingPage(t, render);

    assert.match(played.afterRender, /^refused: /u);
    assert.equal(played.ready, true);
    assert.match(played.afterAgentReady, /^refused: .*„Gesehen, wieder bereit“/u);
    assert.equal(played.seen, true);
    assert.equal(played.afterSeen, 'merged');
  });
}

test('radwerk-1: the refusal names the merged part the sketch is checked against', (t) => {
  const played = playBookingPage(t, 'changed');

  for (const refusal of [played.afterSiteHeaderMerge, played.afterRender, played.afterAgentReady])
    assert.match(refusal, /components\/site-header/u);
});

test('radwerk-1: the same changed re-render twice leaves the lock as it was', (t) => {
  const designRoot = radwerkWithReadyBookingPage(t);
  studioRenders(designRoot, 'equal');
  markUsersChecking(designRoot, PRODUCT, 'components/site-header');

  studioRenders(designRoot, 'changed');
  const first = [statusOf(designRoot), merge(designRoot)];
  studioRenders(designRoot, 'changed');

  assert.deepEqual([statusOf(designRoot), merge(designRoot)], first);
  assert.equal(first[0], 'checking');
});
