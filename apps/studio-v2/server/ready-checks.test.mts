import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type DirectionFacts, READY_CHECKS, runReadyChecks } from './ready-checks.mts';

const directionOf = (key: string, overrides: Partial<DirectionFacts> = {}): DirectionFacts => ({
  key,
  where: `sketch/${key}/direction.component.ts`,
  source: '',
  css: [],
  typeError: undefined,
  clipped: [],
  switchFailures: [],
  tokens: { undefinedVars: [], channelVars: [] },
  ...overrides,
});

test('the runner lists each direction with its checks in order', () => {
  const reasons = runReadyChecks(
    [
      directionOf('a', { clipped: ['Titel'], typeError: 'TS2322', css: [':host { color: #ff0000; }'] }),
      directionOf('b', { tokens: { undefinedVars: [], channelVars: ['--et-surface-background'] } }),
    ],
    { mergedParts: [], productHasTheme: true },
  );

  assert.deepEqual(reasons, [
    'Richtung a: Typfehler TS2322',
    'Richtung a: im Studio abgeschnitten: Titel - gib dem Inhalt Platz.',
    'Richtung a: feste Farben #ff0000 - nimm Theme-Tokens.',
    'Richtung b: --et-surface-background in sketch/b/direction.component.ts sind Farbkanäle - nur in rgb(var(...)).',
  ]);
});

test('a clean direction passes every check', () => {
  assert.deepEqual(runReadyChecks([directionOf('a')], { mergedParts: [], productHasTheme: true }), []);
});

test('every ready check has its own id', () => {
  const ids = READY_CHECKS.map(({ id }) => id);

  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 8);
});
