import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withoutOpenQuestions } from '../src/app/chat-items.ts';

test('an adopt drops the question cards nobody answered and keeps the rest', () => {
  const items = [
    { kind: 'agent', id: 'a', text: 'Frage' },
    { kind: 'questions', id: 'q1', set: {}, answered: null },
    { kind: 'questions', id: 'q2', set: {}, answered: { audience: ['erwachsene'] } },
    { kind: 'user', id: 'u', text: 'Ersetzen' },
  ];

  assert.deepEqual(
    withoutOpenQuestions(items).map((item) => item.id),
    ['a', 'q2', 'u'],
  );
});
