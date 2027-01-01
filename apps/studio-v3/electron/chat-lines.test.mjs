import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stateLinesOf } from '../src/app/chat-lines.ts';

const state = (id, rest = {}) => ({
  id,
  ids: [],
  isFirst: false,
  isOutside: false,
  isCurrent: false,
  undone: false,
  ...rest,
});

test('each state is one line in the words of the chat, the newest first', () => {
  const items = [
    { kind: 'user', id: 'm1', text: 'Der Filter soll nach oben' },
    { kind: 'agent', id: 'a1', text: 'Fertig.' },
    { kind: 'event', id: 'e1', text: 'Regal nach unten', changeId: 'c1' },
    { kind: 'event', id: 'e2', text: 'Gewählt', changeId: 'c2' },
  ];
  const states = [
    state('s0', { isFirst: true }),
    state('s1', { ids: ['c2', 'm1'], isCurrent: true }),
    state('s2', { ids: ['c1'], undone: true }),
    state('s3', { isOutside: true, undone: true }),
  ];
  assert.deepEqual(
    stateLinesOf({ items, states }).map(({ id, text, isCurrent, undone }) => [id, text, isCurrent, undone]),
    [
      ['s3', 'Änderung außerhalb von Studio', false, true],
      ['s2', 'Regal nach unten', false, true],
      ['s1', 'Der Filter soll nach oben', true, false],
      ['s0', 'Anfang', false, false],
    ],
  );
});
