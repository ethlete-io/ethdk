import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { writeFiles } from './fixtures/section-pick.mjs';
import { quietTurnsOf } from './quiet-turns.mjs';
import { roundStartsOf } from './round-starts.mjs';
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
      shownPage: () => null,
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

    await writeFile(questions, '{ "step": "startseite", "questions": [] }');
    session.openTurns.ended();
    await afterTurn('kino', session, () => undefined);

    assert.deepEqual(sent, []);
    assert.equal(events.filter(({ type }) => type === 'questions').length, 1);

    await writeFile(questions, '{');
    await afterTurn('kino', session, () => undefined);

    assert.match(sent[0], /start\/questions\.json ist ungültig/);
    const errors = () => events.filter(({ type }) => type === 'error').map(({ text }) => text);
    assert.deepEqual(errors(), [], 'a file the agent still repairs is not named in the chat');
    for (let turn = 0; turn < 4; turn++) await afterTurn('kino', session, () => undefined);
    assert.equal(sent.length, 3);
    assert.deepEqual(errors(), ['Studio hat die Fragen des Agenten nicht übernommen; es bleibt, wie es war.']);
  } finally {
    await rm(dir, { recursive: true });
  }
});

test('questions whose check a new message ended are asked after the next turn', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-ended-check-'));
  const folder = join(dir, '.ethlete', 'design', 'kino');
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'product.json'), '{ "name": "Kino" }');
  await writeFile(join(folder, 'start', 'questions.json'), '{ "step": "startseite", "questions": [] }');
  let ended = false;
  let questions = null;
  const queued = [];
  const session = {
    productId: 'kino',
    root: join(dir, '.ethlete', 'design'),
    writes: new Set(),
    check: checkTrackerOf(),
    userTurns: 1,
    openTurns: quietTurnsOf(),
    get questions() {
      return questions;
    },
    set questions(text) {
      questions = text;
      ended = true;
    },
  };
  const { afterTurn } = turnAfterOf({
    run: { project: dir, generation: 0 },
    emit: () => undefined,
    projectInfo: async () => ({ path: dir, products: [] }),
    productFolderOf: () => folder,
    watch: {
      emitStart: async () => undefined,
      shownPage: () => null,
      checkSizes: async () => undefined,
      checkSplits: async () => false,
      openRoundFindingsOf: () => [],
    },
    chat: { liveSession: () => session, queueQuestions: (_session, set) => queued.push(set) },
  });

  try {
    await afterTurn(
      'kino',
      session,
      () => undefined,
      () => ended,
    );
    assert.equal(queued.length, 0);
    await afterTurn('kino', session, () => undefined);
    assert.equal(queued.length, 1);
  } finally {
    await rm(dir, { recursive: true });
  }
});

test('the end of a turn checks the new page it drew, not the one another chat still draws', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-two-chats-'));
  const folder = join(dir, '.ethlete', 'design', 'kino');
  await mkdir(folder, { recursive: true });
  await writeFiles(folder, {
    'pages/start/page.json': JSON.stringify({ free: true, split: true, name: 'Startseite' }),
    'pages/start/page.html': '<section studio-element-anfang data-section="anfang" data-name="Anfang"></section>',
    'pages/start/page.css': '',
    'pages/start/page.component.ts': 'export class Seite {}',
    'elements/anfang/anfang.json': JSON.stringify({ name: 'Anfang', page: 'start', tag: 'section' }),
    'elements/anfang/anfang.html': '<h1>Eins</h1>',
    'elements/anfang/anfang.css': '',
  });
  await writeFile(join(folder, 'product.json'), '{ "name": "Kino" }');
  for (const page of ['eigene', 'fremde']) {
    const round = join(folder, 'pages', page, 'layouts-round-1');
    await mkdir(round, { recursive: true });
    await writeFile(join(round, 'a.json'), JSON.stringify({ name: 'A', why: 'Klar.', page: { name: page } }));
    await writeFile(join(round, 'a.html'), '<section data-section="eins" data-name="Eins"></section>');
    await writeFile(join(round, 'a.css'), '');
  }
  const root = join(dir, '.ethlete', 'design');
  const starts = roundStartsOf({ refresh: async () => undefined });
  const chatOf = (key) => ({
    key,
    productId: 'kino',
    root,
    cwd: dir,
    writes: new Set(),
    check: checkTrackerOf(),
    userTurns: 1,
    openTurns: quietTurnsOf(),
  });
  const [own, other] = ['eigener', 'fremder'].map(chatOf);
  await starts.event(other, {
    type: 'tool',
    id: '1',
    name: 'Write',
    path: join(folder, 'pages', 'fremde', 'layouts-round-1', 'a.html'),
  });
  const checked = [];
  const { afterTurn } = turnAfterOf({
    run: { project: dir, generation: 0 },
    emit: () => undefined,
    projectInfo: async () => ({ path: dir, products: [] }),
    productFolderOf: () => folder,
    watch: {
      emitStart: async () => undefined,
      shownPage: () => ({ id: null, known: ['start'] }),
      checkSizes: async () => undefined,
      checkSplits: async (_id, states) => {
        checked.push(...states.map(({ pageId }) => pageId).filter((id) => id && id !== 'start'));
        return false;
      },
      openRoundFindingsOf: () => [],
    },
    chat: { liveSession: () => own, send: async () => undefined },
    pagesDrawnBesides: (productId, key) => starts.pagesOf(productId, { besides: key }).map(({ id }) => id),
  });

  try {
    assert.deepEqual(
      starts.pagesOf('kino').map(({ id }) => id),
      ['fremde'],
    );
    await afterTurn('eigener', own, () => undefined);
    assert.deepEqual(checked, ['eigene']);
  } finally {
    starts.clear();
    await rm(dir, { recursive: true });
  }
});
