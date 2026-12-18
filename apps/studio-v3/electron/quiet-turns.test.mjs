import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quietTurnsOf, refusalTrackerOf, sessionReuseOf } from './quiet-turns.mjs';
import { gaveUpLineOf } from './studio-ipc.mjs';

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

const REFUSED = 'pages/start/page.json ist ungültig: Abschnitt 1 ("kopf"): <script> ist nicht erlaubt';

test('the same refusal goes back to the agent on every step until the limit, then it is given up once', () => {
  const tracker = refusalTrackerOf(3);
  const steps = [1, 2, 3, 4, 5].map(() => tracker.step([REFUSED]));
  assert.deepEqual(
    steps.map((step) => step.ask.length),
    [1, 1, 1, 0, 0],
  );
  assert.deepEqual(
    steps.map((step) => step.giveUp.length),
    [0, 0, 0, 1, 0],
  );
});

test('a refusal the agent fixed starts over when it comes back', () => {
  const tracker = refusalTrackerOf(1);
  tracker.step([REFUSED]);
  assert.equal(tracker.step([REFUSED]).giveUp.length, 1);
  tracker.step([]);
  assert.deepEqual(tracker.step([REFUSED]), { ask: [REFUSED], giveUp: [] });
});

test('the give-up line is plain German with the section name and no tag or reason', () => {
  const line = gaveUpLineOf(REFUSED, { kopf: 'Kopf mit Versprechen' });
  assert.match(
    line,
    /Der Abschnitt „Kopf mit Versprechen“ der Startseite hat auch nach mehreren Versuchen nicht geklappt/,
  );
  assert.match(line, /Die Seite bleibt, wie sie war/);
  assert.doesNotMatch(line, /[<>]|script|"kopf"/);
});
