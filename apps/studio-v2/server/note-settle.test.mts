import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settleNote } from '../src/app/notes/note-settle.mts';

test('a refused save keeps the note and names the reason', () => {
  assert.deepEqual(settleNote(3, { id: 4, reason: 'Diesen Sketch gibt es nicht.' }), {
    state: 'refused',
    reason: 'Diesen Sketch gibt es nicht.',
  });
});

test('a saved note clears the field', () => {
  assert.deepEqual(settleNote(3, { id: 4, reason: null }), { state: 'saved' });
});

test('an older result or a box that sent nothing waits', () => {
  assert.deepEqual(settleNote(3, { id: 3, reason: null }), { state: 'waiting' });
  assert.deepEqual(settleNote(null, { id: 9, reason: 'x' }), { state: 'waiting' });
});
