import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withHistory } from '../src/app/chat-items.ts';

const set = { step: 'startseite', questions: [{ id: 'weiter', text: 'Was kommt jetzt?' }] };
const history = [
  { kind: 'user', id: 'u1', text: 'Mach es ruhiger.' },
  { kind: 'agent', id: 'a1', text: 'Gut.' },
  { kind: 'event', id: 'e1', text: 'Übernommen.', changeId: 'c1' },
  { kind: 'questions', id: 'q1', set, next: true, answered: null },
];

test('lines that came before the history follow it', () => {
  const error = { kind: 'error', id: 'local-1', text: 'Das hat nicht geklappt.' };
  const agent = { kind: 'agent', id: 'a2', text: 'Gut.' };

  assert.deepEqual(withHistory([error, agent], history), [...history, error, agent]);
});

test('a line the history already holds comes once', () => {
  const live = [
    { kind: 'agent', id: 'a1', text: 'Gut.' },
    { kind: 'event', id: 'local-1', text: 'Übernommen.', changeId: 'c1' },
    { kind: 'questions', id: 'local-2', set, answered: null, next: true },
  ];

  assert.deepEqual(withHistory(live, history), history);
});
