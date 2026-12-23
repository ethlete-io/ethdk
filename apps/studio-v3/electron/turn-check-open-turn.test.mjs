import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { quietTurnsOf } from './quiet-turns.mjs';
import { checkTrackerOf, turnAfterOf } from './turn-check.mjs';

test('a questions file the next open turn is still writing is not sent back to the agent', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-open-turn-'));
  const folder = join(dir, '.ethlete', 'design', 'kino');
  const questions = join(folder, 'start', 'questions.json');
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'product.json'), '{ "name": "Kino" }');
  await writeFile(questions, '');

  const events = [];
  const sent = [];
  const session = {
    productId: 'kino',
    root: join(dir, '.ethlete', 'design'),
    writes: new Set(),
    check: checkTrackerOf(),
    userTurns: 1,
    openTurns: quietTurnsOf(),
  };
  const { afterTurn } = turnAfterOf({
    run: { project: dir, generation: 0 },
    emit: (event) => events.push(event),
    projectInfo: async () => ({ path: dir, products: [] }),
    productFolderOf: () => folder,
    watch: {
      emitStart: async () => undefined,
      shownPageIdFor: () => null,
      checkSizes: async () => undefined,
      checkSplits: async () => false,
      openRoundFindingsOf: () => [],
    },
    chat: {
      liveSession: () => session,
      queueQuestions: (_session, set) => events.push({ type: 'questions', set }),
      send: async (_key, _id, text) => sent.push(text),
    },
  });

  try {
    session.openTurns.sent(false);
    await afterTurn('kino', session, () => undefined);

    assert.deepEqual(sent, []);
    assert.deepEqual(
      events.filter(({ type }) => type === 'error'),
      [],
    );

    await writeFile(questions, '{ "step": "richtung", "questions": [] }');
    session.openTurns.ended();
    await afterTurn('kino', session, () => undefined);

    assert.deepEqual(sent, []);
    assert.equal(events.filter(({ type }) => type === 'questions').length, 1);

    await writeFile(questions, '{');
    await afterTurn('kino', session, () => undefined);

    assert.match(sent[0], /start\/questions\.json ist ungültig/);
  } finally {
    await rm(dir, { recursive: true });
  }
});
