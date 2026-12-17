import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quietTurnsOf } from './quiet-turns.mjs';

test('a quiet fix turn swallows only its own reply, not the follow-up sent before it', () => {
  const turns = quietTurnsOf();
  turns.sent(false);
  turns.sent(true);
  assert.equal(turns.quiet, false);
  turns.ended();
  assert.equal(turns.quiet, true);
  turns.ended();
  assert.equal(turns.quiet, false);
});

test('a reply that arrives after a quiet turn ended is shown', () => {
  const turns = quietTurnsOf();
  turns.sent(true);
  turns.ended();
  turns.sent(false);
  assert.equal(turns.quiet, false);
});
