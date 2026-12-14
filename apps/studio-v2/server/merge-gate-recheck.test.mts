import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { hoerbarBeforeLogoMerge } from './__fixtures__/hoerbar-5.mts';
import { radwerkWithReadyBookingPage } from './__fixtures__/radwerk-1.mts';
import { mergeSketch, writeFileMaking } from './sketch-actions.mts';
import { beforeMergeOf, markAdaptationSeen, markUsersChecking } from './sketch-checking.mts';
import { markReady } from './sketch-ready.mts';
import { takeSketchCases, untilCompared } from './sketch-recheck.mts';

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

const LOCKED_RENDERS = ['changed', 'unrendered'] as const;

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

test('radwerk-1: before Studio renders the booking page again, merge and ready both answer that it still compares', (t) => {
  const played = playBookingPage(t, 'none');

  assert.match(played.afterRender, /^refused: Studio vergleicht den Sketch noch mit components\/site-header/u);
  assert.equal(played.ready, false);
  assert.match(played.afterAgentReady, /^refused: Studio vergleicht/u);
  assert.equal(played.seen, false);
});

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

const HEADER_CASES = { 'a phone 390': 'header 1', 'a desktop 1440': 'header 2' };

const readyAs = (designRoot: string, product: string, sketch: string) =>
  markReady({
    designRoot,
    product,
    sketch,
    compileErrorOf: () => null,
    layoutOf: () => [],
    switchFailuresOf: () => [],
    typeErrorsOf: () => new Map<string, string>(),
    templateCheckOf: () => ({ errors: new Map<string, string[]>(), unusedImports: new Map<string, string[]>() }),
    themeVars: { defined: new Set<string>(), channels: new Set<string>() },
    write: writeFileMaking,
  });

const mergeAs = (designRoot: string, product: string, sketch: string) => {
  const pending = beforeMergeOf(designRoot, product, sketch);
  const result = mergeSketch({ designRoot, product, sketch, isRed: () => false, write: writeFileMaking });
  if (result.ok && pending) markUsersChecking(designRoot, product, 'foundations/logo', writeFileMaking, pending);

  return result.ok ? 'merged' : `refused: ${result.reason}`;
};

const headerStatusOf = (designRoot: string) =>
  JSON.parse(readFileSync(join(designRoot, 'hoerbar', 'sketches', 'components-header', 'sketch.json'), 'utf8')).status;

/**
 * Rehearsal hoerbar-5 07:12:16-07:12:45: the user merges the logo's move from hex colours to theme roles, which
 * components/header imports; the designer runs ready on the header before Studio has rendered it again; then Studio
 * renders it and finds every case equal.
 */
test('hoerbar-5: a ready before the re-render leaves the header to it, and an equal render sets it ready', (t) => {
  const designRoot = hoerbarBeforeLogoMerge(t);
  takeSketchCases(designRoot, 'hoerbar', 'components-header', HEADER_CASES);

  assert.equal(mergeAs(designRoot, 'hoerbar', 'foundations-logo'), 'merged');
  assert.equal(headerStatusOf(designRoot), 'checking');

  const early = mergeAs(designRoot, 'hoerbar', 'components-header');
  assert.match(early, /^refused: Studio vergleicht den Sketch noch mit foundations\/logo/u);

  const ready = readyAs(designRoot, 'hoerbar', 'components-header');
  assert.equal(ready.ok, false);
  assert.match(!ready.ok ? ready.reason : '', /Studio vergleicht den Sketch noch/u);

  takeSketchCases(designRoot, 'hoerbar', 'components-header', HEADER_CASES);

  assert.equal(headerStatusOf(designRoot), 'ready');
  assert.equal(mergeAs(designRoot, 'hoerbar', 'components-header'), 'merged');
});

test('hoerbar-5: a merge right after the logo merge waits for the re-render and merges when it is equal', async (t) => {
  const designRoot = hoerbarBeforeLogoMerge(t);
  takeSketchCases(designRoot, 'hoerbar', 'components-header', HEADER_CASES);
  mergeAs(designRoot, 'hoerbar', 'foundations-logo');

  setTimeout(() => takeSketchCases(designRoot, 'hoerbar', 'components-header', HEADER_CASES), 50);
  await untilCompared(designRoot, 'hoerbar', 'components-header', { timeoutMs: 5000, stepMs: 10 });

  assert.equal(mergeAs(designRoot, 'hoerbar', 'components-header'), 'merged');
});

test('hoerbar-5: with no re-render in time the merge answers that Studio still compares', async (t) => {
  const designRoot = hoerbarBeforeLogoMerge(t);
  takeSketchCases(designRoot, 'hoerbar', 'components-header', HEADER_CASES);
  mergeAs(designRoot, 'hoerbar', 'foundations-logo');

  await untilCompared(designRoot, 'hoerbar', 'components-header', { timeoutMs: 30, stepMs: 10 });

  assert.match(mergeAs(designRoot, 'hoerbar', 'components-header'), /^refused: Studio vergleicht/u);
});
