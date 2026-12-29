import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chatLogPathOf, nextPagesSetOf, readChatLog } from './chat-log.mjs';
import { chatSessionsOf } from './chat-sessions.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';
import { turnAfterOf } from './turn-check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const REQUEST = 'Prüfe die Änderung.';
const FOLLOW_UP = 'Hier ist noch ein Hinweis.';
const ANSWER = 'So passt es.';
const FIX = 'Korrigiere sie.';
const LOGGED_OUT = 'Bist du angemeldet?';
const CHECKED_FILE = 'foundations/colors/colors.json';
const QUESTION = {
  step: 'startseite',
  questions: [{ id: 'weiter', text: 'Wie geht es weiter?', choice: 'single', options: [{ id: 'ja', label: ANSWER }] }],
};
const nextPages = () => nextPagesSetOf(['Weiter']);

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (await check()) return;
    await delay(20);
  }
  assert.fail('timed out');
};

const setup = async (
  t,
  id,
  { next = false, fail = false, holdFollowUp = false, intact = false, holdCheck = false } = {},
) => {
  const project = await mkdtemp(join(here, '.questions-after-work-'));
  const root = join(project, '.ethlete', 'design');
  const folder = join(root, id);
  const bin = join(project, 'bin');
  const log = join(project, 'turns.jsonl');
  const fixGate = join(project, 'fix');
  const followUpGate = join(project, 'follow-up');
  await cp(join(here, 'fixtures', 'split-pages', id), folder, { recursive: true });
  const clean = await readFile(join(folder, CHECKED_FILE), 'utf8');
  await mkdir(bin);
  const entries = [
    {
      when: REQUEST,
      files: {
        ...(intact ? {} : { [CHECKED_FILE]: '{' }),
        ...(next ? {} : { 'start/questions.json': JSON.stringify(QUESTION) }),
      },
      say: 'Fertig.',
    },
    {
      when: FIX,
      gate: fixGate,
      files: fail ? {} : { [CHECKED_FILE]: clean },
      exit: fail === 'exit',
      say: 'Korrigiert.',
    },
    { when: FOLLOW_UP, gate: holdFollowUp ? followUpGate : undefined, say: 'Verstanden.' },
    { when: ANSWER, say: 'Danke.' },
    { when: LOGGED_OUT, isLoggedOut: true, say: 'Please run /login' },
  ];
  await writeFile(
    join(bin, 'claude'),
    `#!${process.execPath}
const { appendFileSync, existsSync, mkdirSync, writeFileSync } = require('node:fs');
const { dirname } = require('node:path');
const { createInterface } = require('node:readline');
if (process.argv[2] === 'auth') process.exit(0);
const entries = ${JSON.stringify(entries)};
let id = 0;
const reply = (entry) => {
  const { gate, files = {}, exit, isLoggedOut = false, say } = entry;
  if (gate && !existsSync(gate)) return setTimeout(() => reply(entry), 20);
  if (exit) process.exit(1);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  process.stdout.write(JSON.stringify({
    type: 'assistant', ...(isLoggedOut && { error: 'authentication_failed' }), message: { id: String(++id), content: [{ type: 'text', text: say }] },
  }) + '\\n');
  process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: isLoggedOut, result: say }) + '\\n');
};
createInterface({ input: process.stdin }).on('line', (line) => {
  const text = JSON.parse(line).message.content;
  appendFileSync(${JSON.stringify(log)}, JSON.stringify(text) + '\\n');
  reply(entries.find(({ when }) => text.includes(when)));
});
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: `${bin}:${previous.PATH}`,
    STUDIO_V3_PROJECT: project,
  });
  const events = [];
  const outcomes = [];
  const emit = (event) => events.push(event);
  const run = { project, generation: 0 };
  const checkGate = Promise.withResolvers();
  if (!holdCheck) checkGate.resolve();
  let checks = 0;
  let startFails = false;
  const watch = {
    emitStart: async () => undefined,
    shownPage: () => null,
    checkSizes: () => (checks++ ? undefined : checkGate.promise),
    checkSplits: async () => false,
    openRoundFindingsOf: () => [],
  };
  const chat = chatSessionsOf({
    run,
    emit,
    isCurrent: (at) => at === run.generation,
    productFolderOf: () => folder,
    agentSettingsPath: join(project, 'agent-settings.json'),
    shownPageOf: () => null,
    onIdle: (_session, outcome) => outcomes.push(outcome),
    afterTurn: (...args) => turn.afterTurn(...args),
    addDirsOf: async () => {
      if (startFails) {
        startFails = false;
        throw new Error('Start fehlgeschlagen');
      }

      return [];
    },
  });
  const turn = turnAfterOf({
    run,
    emit,
    projectInfo: async () => ({ path: project }),
    productFolderOf: () => folder,
    watch,
    chat,
  });
  const stop = () => {
    run.generation++;
    chat.flushChats();
    chat.stopAgents();
    chat.clear();
  };
  t.after(async () => {
    checkGate.resolve();
    await stop();
    process.env = previous;
    await rm(project, { recursive: true, force: true });
  });
  const turns = async () => completeJsonlLines(await readFile(log, 'utf8').catch(() => ''));
  const readCards = async () => (await readChatLog(chatLogPathOf(folder))).filter(({ kind }) => kind === 'questions');
  const cardEvents = () => events.filter(({ type }) => type === 'questions');
  const idleEvents = () => events.filter(({ type, busy }) => type === 'busy' && !busy);
  const repairStarted = () =>
    until(async () => (await turns()).some((text) => text.includes(FIX))).catch(async () =>
      assert.fail(
        JSON.stringify({
          errors: events.filter(({ type }) => type === 'error'),
          turns: (await turns()).map((text) => text.slice(-200)),
        }),
      ),
    );
  const reopen = async () => {
    const handlers = new Map();
    const stopIpc = registerStudioIpc({
      ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
      app: { getPath: () => project },
      window: { isDestroyed: () => false, webContents: { send: (_name, event) => emit(event) } },
    });
    try {
      await handlers.get('product:watch')({}, { key: id, productId: id });
    } finally {
      await stopIpc();
    }
  };

  return {
    events,
    outcomes,
    checkLogin: () => chat.checkLogin(),
    turns,
    readCards,
    cardEvents,
    idleEvents,
    repairStarted,
    stop,
    reopen,
    checkStarted: () => until(() => checks),
    releaseCheck: () => checkGate.resolve(),
    failCheck: (error) => checkGate.reject(error),
    failNextStart: async () => {
      startFails = true;
      await writeFile(join(project, 'agent-settings.json'), JSON.stringify({ cli: 'claude', model: 'haiku' }));
    },
    releaseFix: () => writeFile(fixGate, ''),
    releaseFollowUp: () => writeFile(followUpGate, ''),
    send: (text, options) => chat.send(id, id, text, options),
    start: () => chat.send(id, id, REQUEST, next ? { asks: nextPages, event: true } : {}),
  };
};

for (const id of ['tischlerei', 'lagerleitstand']) {
  for (const next of [false, true]) {
    test(`${id}: a ${next ? 'next-page' : 'guide'} question is first shown after the hidden repair`, async (t) => {
      const studio = await setup(t, id, { next });
      await studio.start();
      await studio.repairStarted();

      assert.equal(studio.cardEvents().length, 0, 'the question is hidden during repair');
      assert.equal(studio.idleEvents().length, 0, 'the chat is busy through the check');
      assert.equal((await studio.readCards()).length, 0);

      await studio.releaseFix();
      await until(() => studio.cardEvents().length && studio.idleEvents().length);
      assert.equal(studio.cardEvents().length, 1);
      assert.ok(studio.events.indexOf(studio.idleEvents()[0]) < studio.events.indexOf(studio.cardEvents()[0]));
      assert.equal((await studio.turns()).length, 2, 'the question is the last action');
      const [card] = await studio.readCards();
      const questionId = card.set.questions[0].id;
      await studio.send(ANSWER, { answers: { [questionId]: ['ja'] } });
      await until(() => studio.idleEvents().length === 2);
      assert.equal(studio.cardEvents().length, 1);
      assert.deepEqual((await studio.readCards())[0].answered, { [questionId]: ['ja'] });
    });
  }
}

for (const [fail, reason, repairs] of [
  ['checks', 'nicht übernommen', 3],
  ['exit', 'Die Arbeit ist abgebrochen', 1],
]) {
  test(`a terminal ${fail === 'exit' ? 'agent exit' : 'check failure'} is reported before the guide question`, async (t) => {
    const studio = await setup(t, 'tischlerei', { fail });
    await studio.releaseFix();
    await studio.start();
    await until(() => studio.cardEvents().length);
    const failure = studio.events.find(({ type, text }) => type === 'error' && text.includes(reason));

    assert.ok(failure);
    assert.ok(studio.events.indexOf(failure) < studio.events.indexOf(studio.cardEvents()[0]));
    assert.equal((await studio.turns()).filter((text) => text.includes(FIX)).length, repairs);
  });
}

test('a message during repair leaves the guide question pending through its own turn', async (t) => {
  const studio = await setup(t, 'lagerleitstand', { holdFollowUp: true });
  await studio.start();
  await studio.repairStarted();
  await studio.send(FOLLOW_UP);
  await studio.releaseFix();
  await until(async () => (await studio.turns()).some((text) => text.includes(FOLLOW_UP)));
  assert.equal(studio.cardEvents().length, 0);
  await studio.releaseFollowUp();
  await until(() => studio.cardEvents().length && studio.idleEvents().length);
  assert.equal(studio.cardEvents().length, 1);
});

for (const id of ['tischlerei', 'lagerleitstand']) {
  test(`${id}: a message during the check is answered and the chat is idle without waiting for that check`, async (t) => {
    const studio = await setup(t, id, { next: true, intact: true, holdCheck: true });
    await studio.start();
    await studio.checkStarted();
    assert.equal(studio.idleEvents().length, 0, 'the chat is busy through the check');
    await studio.send(FOLLOW_UP);
    await until(() => studio.idleEvents().length);
    const shown = studio.events.length;
    studio.releaseCheck();
    await delay(300);

    assert.deepEqual(studio.events.slice(shown), []);
  });

  test(`${id}: a check that a message ended sends no repair of its own`, async (t) => {
    const studio = await setup(t, id, { next: true, holdCheck: true, holdFollowUp: true });
    await studio.start();
    await studio.checkStarted();
    await studio.send(FOLLOW_UP);
    studio.releaseCheck();
    await delay(300);
    await studio.releaseFollowUp();
    await studio.repairStarted();
    await delay(300);
    await studio.releaseFix();
    await until(() => studio.idleEvents().length);

    assert.equal((await studio.turns()).filter((text) => text.includes(FIX)).length, 1);
  });
}

for (const id of ['tischlerei', 'lagerleitstand'])
  test(`${id}: a check that breaks off tells what it means for the design, the error stays in the log`, async (t) => {
    const logged = t.mock.method(console, 'error', () => undefined);
    const studio = await setup(t, id, { next: true, intact: true, holdCheck: true });
    await studio.start();
    await studio.checkStarted();
    studio.failCheck(new Error("EACCES: permission denied, open '/a/b.json'"));
    await until(() => studio.idleEvents().length);

    assert.deepEqual(
      studio.events.filter(({ type }) => type === 'error').map(({ text }) => text),
      ['Die letzte Änderung ist vielleicht nicht vollständig. Sieh sie dir an und schreib dem Agenten, was fehlt.'],
    );
    assert.match(logged.mock.calls.map(({ arguments: [line] }) => line).join('\n'), /EACCES/u);
  });

test('the chat is idle when the session that replaces a checked one does not start', async (t) => {
  const studio = await setup(t, 'tischlerei', { next: true, intact: true, holdCheck: true });
  await studio.start();
  await studio.checkStarted();
  await studio.failNextStart();
  await assert.rejects(studio.send(FOLLOW_UP), /Start fehlgeschlagen/u);
  studio.releaseCheck();
  await delay(300);

  assert.equal(studio.idleEvents().length, 1);
  assert.deepEqual(studio.outcomes, ['broken']);
});

test('a failed start tells no end while another message waits and goes on', async (t) => {
  const studio = await setup(t, 'tischlerei', { next: true, intact: true, holdCheck: true });
  await studio.start();
  await studio.checkStarted();
  await studio.failNextStart();
  const failed = assert.rejects(studio.send(FOLLOW_UP), /Start fehlgeschlagen/u);
  const next = studio.send(ANSWER);
  await failed;
  await next;
  studio.releaseCheck();
  await until(() => studio.outcomes.length);
  await delay(300);

  assert.equal((await studio.turns()).filter((text) => text.includes(ANSWER)).length, 1);
  assert.deepEqual(studio.outcomes, ['done']);
  assert.equal(studio.events.findLast(({ type }) => type === 'busy').busy, false);
});

for (const waits of [false, true])
  test(`a message sent again after the login that does not start tells ${waits ? 'no end while another waits' : 'one end'}`, async (t) => {
    const studio = await setup(t, 'tischlerei', { intact: true });
    await studio.send(LOGGED_OUT);
    await until(() => studio.outcomes.length);
    studio.outcomes.length = 0;
    await studio.failNextStart();
    await studio.checkLogin();
    if (waits) await studio.send(ANSWER);
    await until(() => studio.outcomes.length);
    await delay(300);

    assert.equal(
      studio.events.filter(({ text }) => text === 'Der Agent ist nicht gestartet. Schreib ihm noch einmal.').length,
      1,
    );
    assert.deepEqual(studio.outcomes, [waits ? 'done' : 'broken']);
  });

for (const id of ['tischlerei', 'lagerleitstand'])
  test(`${id}: a wish that the work before the question meets is not asked for`, async (t) => {
    const studio = await setup(t, id, { next: true });
    let open = ['Weiter', 'Direkt anrufen'];
    await studio.send(REQUEST, { asks: () => nextPagesSetOf(open), event: true });
    await studio.repairStarted();
    open = ['Direkt anrufen'];
    await studio.releaseFix();
    await until(() => studio.cardEvents().length);
    const labels = studio.cardEvents()[0].set.questions[0].options.map(({ label }) => label);
    assert.deepEqual(labels, ['Direkt anrufen', 'Erstmal Pause machen']);
  });

test('a message during repair answers the pending next-page question', async (t) => {
  const studio = await setup(t, 'lagerleitstand', { next: true });
  await studio.start();
  await studio.repairStarted();
  await studio.send(FOLLOW_UP);
  await studio.releaseFix();
  await until(async () => (await studio.turns()).some((text) => text.includes(FOLLOW_UP)));
  await until(() => studio.idleEvents().length);
  assert.equal(studio.cardEvents().length, 0);
  assert.equal((await studio.readCards()).length, 0);
});

for (const next of [false, true]) {
  test(`stopping a repair preserves the ${next ? 'next-page' : 'guide'} question once in reopened history`, async (t) => {
    const studio = await setup(t, 'tischlerei', { next });
    await studio.start();
    await studio.repairStarted();
    assert.equal(studio.cardEvents().length, 0);
    studio.stop();
    await studio.reopen();

    const [history] = studio.events.filter(({ type }) => type === 'history');
    const cards = history.items.filter(({ kind }) => kind === 'questions');
    assert.equal(cards.length, 1);
    assert.equal(!!cards[0].next, next);
    assert.equal(studio.cardEvents().length, 0);
  });
}
