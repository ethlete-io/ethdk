import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  combinedRoundBlockOf,
  type HeaderState,
  headerReasonsOf,
  mergeBlockOf,
  roundBlockOf,
} from './blocked-reason.mts';

const readyThreeDirections: HeaderState = {
  isChange: false,
  roundOpen: false,
  hasNotes: true,
  widthPicksMissing: false,
  status: 'ready',
  awaits: null,
  openChildren: [],
  checkingFor: [],
  adapted: false,
  workingOut: false,
  comparing: false,
  pickedInLastRound: false,
  changePairsComplete: true,
  drawing: [],
};

test('a ready three-direction sketch without a pick names the pick at Mergen, not at Neue Runde', () => {
  assert.equal(mergeBlockOf(readyThreeDirections)?.kind, 'no-pick');
  assert.deepEqual(headerReasonsOf(readyThreeDirections), {
    round: null,
    merge: { kind: 'no-pick', text: 'Erst eine Richtung wählen' },
    info: null,
  });
});

test('a sketch without notes names the note next to the disabled Neue Runde', () => {
  const state = { ...readyThreeDirections, hasNotes: false, pickedInLastRound: true };

  assert.equal(mergeBlockOf(state), null);
  assert.equal(roundBlockOf(state)?.kind, 'no-note');
  assert.deepEqual(headerReasonsOf(state), {
    round: { kind: 'no-note', text: 'Erst eine Notiz speichern' },
    merge: null,
    info: null,
  });
});

test('a page with a missing width pick names the width pick', () => {
  const state = { ...readyThreeDirections, widthPicksMissing: true, pickedInLastRound: true };

  assert.equal(roundBlockOf(state)?.kind, 'width-picks');
});

test('enabled buttons leave the header without a reason line', () => {
  const state = { ...readyThreeDirections, pickedInLastRound: true };

  assert.equal(mergeBlockOf(state), null);
  assert.equal(roundBlockOf(state), null);
  assert.deepEqual(headerReasonsOf(state), { round: null, merge: null, info: null });
});

test('a reason the header already shows is not repeated for the button', () => {
  const state = { ...readyThreeDirections, openChildren: ['genre-chip'] };

  assert.deepEqual(headerReasonsOf(state), {
    round: null,
    merge: null,
    info: { kind: 'open-children', text: 'Erst die Teile mergen: genre-chip' },
  });
});

test('a not-ready or running round is left to the progress line', () => {
  const state = { ...readyThreeDirections, status: 'drawing', roundOpen: true, pickedInLastRound: true };

  assert.equal(mergeBlockOf(state)?.kind, 'not-ready');
  assert.equal(roundBlockOf(state)?.kind, 'round-open');
  assert.deepEqual(headerReasonsOf(state), { round: null, merge: null, info: null });
});

test('a change waits for its before and after pictures', () => {
  const state = { ...readyThreeDirections, isChange: true, changePairsComplete: false };

  assert.equal(mergeBlockOf(state)?.kind, 'change-pictures');
  assert.equal(headerReasonsOf(state).merge?.kind, 'change-pictures');
  assert.equal(headerReasonsOf(state).round, null);
});

test('a ready sketch the agent draws again names the drawing at Mergen, not the pick', () => {
  const state = { ...readyThreeDirections, hasNotes: false, drawing: ['a'] };

  assert.deepEqual(headerReasonsOf(state).merge, { kind: 'drawing', text: 'zeichnet a' });
  assert.deepEqual(mergeBlockOf({ ...state, isChange: true }), { kind: 'drawing', text: 'zeichnet a' });
});

test('a combined sketch names why Noch eine Runde is disabled, and is free with a saved note', () => {
  assert.deepEqual(combinedRoundBlockOf({ ...readyThreeDirections, hasNotes: false }), {
    kind: 'no-note',
    text: 'Erst eine Notiz speichern',
  });
  assert.equal(combinedRoundBlockOf({ ...readyThreeDirections, roundOpen: true })?.kind, 'round-open');
  assert.equal(combinedRoundBlockOf(readyThreeDirections), null);
});

test('a checking sketch the agent adapted names the user step Gesehen, wieder bereit', () => {
  const state = {
    ...readyThreeDirections,
    status: 'checking',
    checkingFor: ['components/serien-karte'],
    adapted: true,
  };

  assert.match(mergeBlockOf(state)?.text ?? '', /Gesehen, wieder bereit/);
  assert.match(headerReasonsOf(state).info?.text ?? '', /Gesehen, wieder bereit/);
});

test('a checking sketch not adapted yet says the agent adapts', () => {
  const state = { ...readyThreeDirections, status: 'checking', checkingFor: ['components/serien-karte'] };

  assert.match(mergeBlockOf(state)?.text ?? '', /der Agent passt an/);
});
