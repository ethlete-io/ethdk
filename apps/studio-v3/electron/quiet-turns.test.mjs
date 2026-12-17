import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quietTurnsOf, sessionReuseOf } from './quiet-turns.mjs';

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

test('a silent fix bound to a session never replaces the session a follow-up started meanwhile', () => {
  const farben = { step: 'farben' };
  const startseite = { step: 'startseite' };
  assert.equal(sessionReuseOf({ running: startseite, step: 'farben', only: farben }), 'skip');
  assert.equal(sessionReuseOf({ running: undefined, step: 'farben', only: farben }), 'skip');
  assert.equal(sessionReuseOf({ running: farben, step: 'farben', only: farben }), 'reuse');
  assert.equal(sessionReuseOf({ running: startseite, step: 'farben', only: null }), 'replace');
});
