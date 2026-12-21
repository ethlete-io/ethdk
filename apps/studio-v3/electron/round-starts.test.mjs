import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { roundStartsOf } from './round-starts.mjs';

const root = '/design';
const sessionOf = (key = 'chat') => ({ key, root, cwd: join(root, 'p'), layoutBrief: null });
const trackerOf = () => {
  const refreshed = [];
  const starts = roundStartsOf({ refresh: (key, productId) => refreshed.push([key, productId]) });

  return { starts, refreshed };
};
const write = (path) => ({ type: 'tool', id: path, name: 'Write', path: join(root, 'p', path) });
const shownOf = (round, key = 'variants') => round[key].map(({ id, name, drawing }) => [id, name, drawing]);

test('a layout round 2 shows a placeholder per variant as soon as the agent starts writing it', () => {
  const { starts } = trackerOf();
  const session = sessionOf();
  const landed = { number: 1, variants: [{ id: 'a', name: 'Alt', page: {} }] };
  const state = { pageId: 'start', page: null, layoutRounds: [landed] };
  starts.event(session, write('pages/start/layouts-round-2/ruhig.html'));
  starts.event(session, write('pages/start/layouts-round-2/laut.html'));
  const shown = starts.marked('p', state, () => session).layoutRounds;
  assert.deepEqual(
    shown.map(({ number }) => number),
    [1, 2],
  );
  assert.deepEqual(shownOf(shown[1]), [
    ['ruhig', 'ruhig', 'Wird gezeichnet\nSchreibt laut.html'],
    ['laut', 'laut', 'Wird gezeichnet\nSchreibt laut.html'],
  ]);
  const half = { number: 2, variants: [{ id: 'ruhig', name: 'Ruhig', page: {} }] };
  const replaced = starts.marked('p', { ...state, layoutRounds: [landed, half] }, () => session).layoutRounds[1];
  assert.deepEqual(
    replaced.variants.map(({ id, drawing }) => [id, !!drawing]),
    [
      ['ruhig', false],
      ['laut', true],
    ],
  );
  starts.turnEnded(session);
  assert.equal(starts.marked('p', state, () => session).layoutRounds.length, 1);
  starts.clear();
});

test('the brief turn shows one planning round that the fan-out ends with its named placeholders', () => {
  const { starts } = trackerOf();
  const session = sessionOf();
  starts.open('chat', 'p', { kind: 'layout', pageId: 'start', held: true });
  const state = { pageId: 'start', page: null, layoutRounds: [] };
  const [round] = starts.marked('p', state, () => session).layoutRounds;
  assert.deepEqual(shownOf(round), [['plant', 'Startseite', 'Plant die Startseite']]);
  starts.event(session, { type: 'thinking' });
  assert.equal(
    starts.marked('p', state, () => session).layoutRounds[0].variants[0].drawing,
    'Plant die Startseite\nÜberlegt',
  );
  session.layoutBrief = { result: '{}' };
  starts.turnEnded(session);
  assert.equal(starts.marked('p', state, () => session).layoutRounds.length, 1);
  starts.end('p', 'layout');
  assert.equal(starts.marked('p', state, () => session).layoutRounds.length, 0);
  starts.clear();
});

test('a foundation step opened at turn start shows its round until the round file lands', () => {
  const { starts } = trackerOf();
  const session = sessionOf();
  starts.open('chat', 'p', { kind: 'farben' });
  const state = { colorRounds: [] };
  const [round] = starts.marked('p', state, () => session).colorRounds;
  assert.deepEqual(shownOf(round, 'palettes'), [['plant', 'Farben', 'Plant die Farben']]);
  starts.event(session, write('start/colors-round-1.json'));
  assert.equal(
    starts.marked('p', state, () => session).colorRounds[0].palettes[0].drawing,
    'Wird gezeichnet\nSchreibt Farbvorschläge',
  );
  const written = { colorRounds: [{ number: 1, palettes: [{ id: 'a' }] }] };
  assert.deepEqual(
    starts.marked('p', written, () => session),
    written,
  );
  starts.turnEnded(session);
  assert.deepEqual(
    starts.marked('p', state, () => session),
    state,
  );
  starts.clear();
});
