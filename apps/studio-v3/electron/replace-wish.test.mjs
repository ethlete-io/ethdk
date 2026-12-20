import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withoutActivityLines, withoutOpenQuestions } from '../src/app/chat-items.ts';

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

test('activity lines of finished turns drop while messages and system lines stay', () => {
  const items = [
    { kind: 'user', id: 'u', text: 'Hallo' },
    { kind: 'thinking', id: 't1', text: 'Überlegt · 7 s · ↓ 750 Tokens' },
    { kind: 'agent', id: 'a', text: 'Antwort' },
    { kind: 'thinking', id: 't2', text: 'Bearbeitet · 122 s · ↓ 18k Tokens' },
    { kind: 'event', id: 'e', text: 'Startseite „Stöbern“ übernommen.' },
  ];

  assert.deepEqual(
    withoutActivityLines(items).map((item) => item.id),
    ['u', 'a', 'e'],
  );
});
