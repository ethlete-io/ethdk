import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickLineOf, withDeliveredLines, withHistory, withNoted } from '../src/app/chat-items.ts';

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

test('a line that waited is not marked in the window that sent it', () => {
  const waiting = { kind: 'user', id: 'u2', text: 'Wärmer.', waits: true };
  const sent = { kind: 'user', id: 'local-1', text: 'Wärmer.' };

  assert.deepEqual(withHistory([], [waiting]), [waiting]);
  assert.deepEqual(withHistory([sent], [waiting]), [{ ...waiting, waits: false }]);
});

test('a line that waited is not marked any more once the agent has it', () => {
  const waiting = ['u2', 'u3'].map((id) => ({ kind: 'user', id, text: 'Wärmer.', waits: true }));

  assert.deepEqual(withDeliveredLines([...history, ...waiting], ['u1', 'u2']), [
    ...history,
    { ...waiting[0], waits: false },
    waiting[1],
  ]);
});

test('a line the history already holds comes once', () => {
  const live = [
    { kind: 'agent', id: 'a1', text: 'Gut.' },
    { kind: 'event', id: 'local-1', text: 'Übernommen.', changeId: 'c1' },
    { kind: 'questions', id: 'local-2', set, answered: null, next: true },
  ];

  assert.deepEqual(withHistory(live, history), history);
});

test('a new line leaves no undo button at the line of an older change', () => {
  const line = { kind: 'event', id: 'local-2', text: 'Verschoben.', changeId: 'c2' };
  const chat = withNoted({ items: history, undoId: 'c1', busy: false }, line);

  assert.deepEqual(chat, { items: [...history, line], undoId: null, busy: false });
});

for (const [what, one, other] of [
  ['Farben', 'Eiche und Leinen', 'Kalk und Moos'],
  ['Schrift', 'Klare Halle', 'Enge Zeile'],
])
  test(`${what}: a pick says "erneut" only for the option that was picked before`, () => {
    const picked = [{ kind: 'event', id: 'e1', text: pickLineOf([], { what, name: one }) }];
    const undone = [...picked, { kind: 'event', id: 'e2', text: `Rückgängig gemacht: ${what} „${other}“ übernommen.` }];

    assert.equal(picked[0].text, `${what} „${one}“ übernommen.`);
    assert.equal(pickLineOf(undone, { what, name: other }), `${what} „${other}“ übernommen.`);
    assert.equal(pickLineOf(undone, { what, name: one }), `${what} „${one}“ erneut übernommen.`);
  });
