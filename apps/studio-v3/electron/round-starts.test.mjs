import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { roundOfPath, roundStartsOf } from './round-starts.mjs';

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
    ['laut', 'laut', 'Wird gezeichnet\nSchreibt laut.html'],
    ['ruhig', 'ruhig', 'Wird gezeichnet\nSchreibt laut.html'],
  ]);
  const half = { number: 2, variants: [{ id: 'ruhig', name: 'Ruhig', page: {} }] };
  const replaced = starts.marked('p', { ...state, layoutRounds: [landed, half] }, () => session).layoutRounds[1];
  assert.deepEqual(
    replaced.variants.map(({ id, drawing }) => [id, !!drawing]),
    [
      ['laut', true],
      ['ruhig', false],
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
  assert.deepEqual(shownOf(round), [['plant', 'Aufbauten', 'Wird geplant']]);
  starts.event(session, { type: 'thinking' });
  assert.equal(starts.marked('p', state, () => session).layoutRounds[0].variants[0].drawing, 'Wird geplant\nÜberlegt');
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
  assert.deepEqual(shownOf(round, 'palettes'), [['plant', 'Paletten', 'Wird geplant']]);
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

test('a section round shows a placeholder per alternative as soon as the agent writes into it', () => {
  const { starts } = trackerOf();
  const session = sessionOf();
  const settled = { section: 'hero', number: 2, alternatives: [{ id: 'a', name: 'Alt' }] };
  const state = { pageId: 'start', sectionRounds: [settled] };
  starts.event(session, write('pages/start/hero-round-3/b.json'));
  starts.event(session, write('pages/start/new-after-hero-round-1/a.json'));
  starts.event(session, write('pages/sammlung/kopf-round-2/a.json'));
  const shown = starts.marked('p', state, () => session).sectionRounds;
  assert.deepEqual(
    shown.map(({ section, number, after }) => [section, number, !!after]),
    [
      ['hero', 1, true],
      ['hero', 2, false],
      ['hero', 3, false],
    ],
  );
  assert.deepEqual(
    shownOf(
      shown.find(({ number }) => number === 3),
      'alternatives',
    ),
    [['b', 'b', 'Wird gezeichnet\nSchreibt a.json']],
  );
  const landed = { section: 'hero', number: 3, alternatives: [{ id: 'b', name: 'Breit' }] };
  const after = { section: 'hero', after: true, number: 1, alternatives: [{ id: 'a', name: 'Neu' }] };
  assert.deepEqual(
    starts.marked('p', { ...state, sectionRounds: [settled, landed, after] }, () => session).sectionRounds,
    [settled, landed, after],
  );
  const halfWritten = { ...landed, alternatives: [{ id: 'b', name: 'Breit', unreadable: true }] };
  const roundThree = (rounds) => rounds.find(({ number }) => number === 3);
  const whileDrawn = starts.marked('p', { ...state, sectionRounds: [settled, halfWritten] }, () => session);
  assert.deepEqual(shownOf(roundThree(whileDrawn.sectionRounds), 'alternatives'), [
    ['b', 'b', 'Wird gezeichnet\nSchreibt a.json'],
  ]);
  starts.turnEnded(session);
  assert.deepEqual(
    roundThree(starts.marked('p', { ...state, sectionRounds: [settled, halfWritten] }, () => session).sectionRounds),
    halfWritten,
  );
  assert.deepEqual(
    starts.marked('p', state, () => session),
    state,
  );
  starts.clear();
});

test("the class file of a section alternative starts its placeholder, Studio's generated files do not", () => {
  const of = (file) => roundOfPath(`pages/start/regal-round-2/${file}`)?.variantId ?? null;
  assert.deepEqual(['a.component.ts', 'a.page.component.ts', 'a.page.html'].map(of), ['a', null, null]);
});

test('a part round shows one placeholder from the write into its round file until the file lands', () => {
  const { starts } = trackerOf();
  const session = sessionOf();
  const state = { parts: [{ id: 'button-haupt', kind: 'button' }], partRounds: [] };
  starts.event(session, write('parts/button-haupt/round-1.json'));
  starts.event(session, write('parts/gibt-es-nicht/round-1.json'));
  const [round, ...rest] = starts.marked('p', state, () => session).partRounds;
  assert.deepEqual(rest, []);
  assert.deepEqual([round.partId, round.kind, round.number], ['button-haupt', 'button', 1]);
  assert.deepEqual(shownOf(round, 'alternatives'), [
    ['plant', 'Alternativen', 'Wird gezeichnet\nSchreibt round-1.json'],
  ]);
  const landed = { ...state, partRounds: [{ partId: 'button-haupt', number: 1, alternatives: [{ id: 'a' }] }] };
  assert.deepEqual(
    starts.marked('p', landed, () => session),
    landed,
  );
  starts.clear();
});
