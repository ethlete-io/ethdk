import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { ownFilesOf } from './page.mjs';
import { startStateOf } from './product-state.mjs';
import { shownProjectOf } from './shown-copy.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';
import { historyOf, statesDirOf } from './states.mjs';

const LONG = 'Lange Aufgabe.';
const TYPED = 'Direkt danach getippt.';
const PICKED = 'Abschnitt gewählt.';

/** Notes every message in `log` and answers each but the long one, and the question for names with the text of `answer` once that file stands. */
const fakeClaude = ({ log, answer }) => `#!${process.execPath}
const fs = require('node:fs');
const say = (text) => {
  const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
  line({ type: 'assistant', message: { id: 'msg-' + Date.now(), content: [{ type: 'text', text }] } });
  line({ type: 'result', is_error: false, duration_ms: 1, result: text });
};
const sayNames = () =>
  fs.existsSync(${JSON.stringify(answer)}) ? say(fs.readFileSync(${JSON.stringify(answer)}, 'utf8')) : setTimeout(sayNames, 20);
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  for (const line of chunk.split('\\n').filter(Boolean)) {
    fs.appendFileSync(${JSON.stringify(log)}, line + '\\n');
    if (line.includes(${JSON.stringify(LONG)})) continue;
    if (line.includes('Give names to the building blocks')) sayNames();
    else say('Fertig.');
  }
});
`;

const until = async (check, what) => {
  for (let tries = 0; tries < 800; tries++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

const studioWith = async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'studio-v3-turn-order-'));
  const folder = join(project, '.ethlete', 'design', 'a');
  const [pick] = PICKS;
  await writeSectionPick(folder, pick, { replaces: true });
  const bin = join(project, 'bin');
  const log = join(project, 'messages.jsonl');
  const answer = join(project, 'names.json');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), fakeClaude({ log, answer }), { mode: 0o755 });
  await writeFile(join(project, 'studio-v3-agent.json'), JSON.stringify({ cli: 'claude' }));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(project, 'claude-config'),
  });
  for (const level of ['error', 'info']) t.mock.method(console, level, () => undefined);
  const handlers = new Map();
  const events = [];
  const open = () =>
    registerStudioIpc({
      ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
      dialog: {},
      app: { getPath: () => project },
      window: {
        isDestroyed: () => false,
        webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
      },
    });
  let stop = open();
  t.after(async () => {
    await stop();
    process.env = previous;
    await rm(project, { recursive: true, force: true, maxRetries: 5 });
  });
  const call = (channel, more) => handlers.get(channel)({}, { key: 'a', productId: 'a', ...more });
  await call('product:watch');
  const messages = () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []);
  const isIdle = () => events.findLast(({ type }) => type === 'busy')?.busy === false;

  const giveNames = async () => {
    const names = { [`elements/${pick.section}`]: 'Neuer Bereich' };
    await writeFile(`${answer}.tmp`, JSON.stringify({ names, same: [] }));
    await rename(`${answer}.tmp`, answer);
  };

  const closeAndOpen = async () => {
    await stop();
    stop = open();
    await call('product:watch');
  };

  return { call, closeAndOpen, giveNames, project, folder, section: pick.section, messages, isIdle };
};

const orderIn = (messages, texts) =>
  messages.flatMap((message) =>
    texts.filter((text) => message.includes(text)).sort((a, b) => message.indexOf(a) - message.indexOf(b)),
  );

const pickOf = (section) => ({ step: 'startseite', round: 1, id: 'fresh', section, text: PICKED });

test('a section is neither moved nor dropped while the turn of the agent is open', async (t) => {
  const { call, project, folder, section, messages } = await studioWith(t);
  const page = join(folder, ownFilesOf('start').html);
  const before = await readFile(page, 'utf8');
  await call('chat:send', { text: LONG });
  await until(() => messages().length, 'the long turn');

  await assert.rejects(
    call('section:move', { section, delta: -1, text: 'Verschoben.' }),
    /sobald der Agent fertig ist/u,
  );
  await assert.rejects(call('section:drop', { section, text: 'Weggelassen.' }), /sobald der Agent fertig ist/u);
  assert.equal(await readFile(page, 'utf8'), before);
  assert.equal((await historyOf(statesDirOf(project, project, 'a'))).undo, null);
});

test('a message typed right after a pick reaches the agent after it', async (t) => {
  const { call, section, messages } = await studioWith(t);
  await Promise.all([call('option:adopt', pickOf(section)), call('chat:send', { text: TYPED })]);
  await until(() => orderIn(messages(), [PICKED, TYPED]).length === 2, 'the pick and the message');

  assert.deepEqual(orderIn(messages(), [PICKED, TYPED]), [PICKED, TYPED]);
});

test('a path of the shown copy reaches neither the agent nor a stored file', async (t) => {
  const { call, project, folder, section, messages, isIdle } = await studioWith(t);
  const shown = shownProjectOf(project, project);
  const file = join('.ethlete', 'design', 'a', ownFilesOf('start').html);
  const place = { step: 'startseite', pageId: 'start', round: 1, option: 'fresh', optionName: 'Neu', x: 1, y: 1 };
  assert.ok(existsSync(join(shown, file)));
  await call('comment:add', { comment: { ...place, text: `Kommentar zu ${join(shown, file)}` } });
  const [{ id }] = (await startStateOf(folder)).comments;
  await call('chat:send', {
    text: `${TYPED} ${join(shown, file)}`,
    commentIds: [id],
    contextSection: section,
    frameErrors: [{ file: join(shown, file), text: `Fehler in http://localhost/@fs${join(shown, file)}:1:2` }],
  });
  const typed = () => messages().find((message) => message.includes(TYPED));
  await until(() => typed() && isIdle(), 'the turn');

  const message = typed();
  for (const mark of [`Kommentar zu ${project}`, `${TYPED} ${project}`, `Fehler in http://localhost/@fs${project}`])
    assert.ok(message.includes(mark), mark);
  const stored = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
  const texts = await Promise.all(stored.map(({ parentPath, name }) => readFile(join(parentPath, name), 'utf8')));
  assert.deepEqual(
    [...messages(), ...texts].filter((text) => text.includes(shown)),
    [],
  );
});

const NOTED = 'Vorher getippt.';
const inTurns = (messages, texts) =>
  messages.map((message) => orderIn([message], texts)).filter(({ length }) => length);

test('a pick made while a message waits for its files reaches the agent once, in a turn after it', async (t) => {
  const { call, section, messages, isIdle } = await studioWith(t);
  await call('chat:hold-place', { messageId: 'held' });
  await Promise.all([call('option:adopt', pickOf(section)), call('chat:send', { text: NOTED, messageId: 'held' })]);
  await until(() => isIdle() && orderIn(messages(), [NOTED, PICKED]).length > 1, 'the message and the pick');

  assert.deepEqual(inTurns(messages(), [NOTED, PICKED]), [[NOTED], [PICKED]]);
});

test('a component a pick removes while its name is asked for is not asked for again', async (t) => {
  const { call, giveNames, section, messages, isIdle } = await studioWith(t);
  const asked = () => messages().filter((message) => message.includes('Give names to the building blocks')).length;
  await until(() => asked() === 1, 'the question of the opening');
  await call('option:adopt', pickOf(section));
  await until(() => asked() === 2 && isIdle(), 'the question after the pick');
  await giveNames();
  await delay(2000);

  assert.equal(asked(), 2);
});

test('a pick that lands while Studio closes reaches the agent once, before the next message', async (t) => {
  const { call, closeAndOpen, section, messages } = await studioWith(t);
  const pick = call('option:adopt', pickOf(section));
  await closeAndOpen();
  await pick;
  assert.deepEqual(orderIn(messages(), [PICKED]), []);

  await call('chat:send', { text: TYPED });
  await until(() => orderIn(messages(), [TYPED]).length, 'the message');
  await call('chat:send', { text: 'Danke.' });
  await until(() => orderIn(messages(), ['Danke.']).length, 'the second message');

  assert.deepEqual(orderIn(messages(), [PICKED, TYPED]), [PICKED, TYPED]);
});

test('a way back that lands while Studio closes is told with the next message', async (t) => {
  const { call, closeAndOpen, section, messages, isIdle } = await studioWith(t);
  await call('option:adopt', pickOf(section));
  await until(() => messages().length && isIdle(), 'the turn of the pick');
  const seen = messages().length;
  const undone = 'Studio hat den Stand gewechselt.';
  const undo = call('state:undo');
  await closeAndOpen();
  await undo;

  await call('chat:send', { text: TYPED });
  await until(() => orderIn(messages().slice(seen), [TYPED]).length, 'the message');
  assert.deepEqual(orderIn(messages().slice(seen), [undone, TYPED]), [undone, TYPED]);
});

test('a pick still behind the open turn of an earlier message when Studio closes reaches the agent with the next one', async (t) => {
  const { call, closeAndOpen, section, messages } = await studioWith(t);
  await call('chat:hold-place', { messageId: 'held' });
  await Promise.all([call('option:adopt', pickOf(section)), call('chat:send', { text: LONG, messageId: 'held' })]);
  await until(() => orderIn(messages(), [LONG]).length, 'the long turn');
  await closeAndOpen();
  await call('chat:send', { text: TYPED });
  await until(() => orderIn(messages(), [TYPED]).length, 'the message');

  assert.deepEqual(inTurns(messages(), [LONG, PICKED, TYPED]), [[LONG], [PICKED, TYPED]]);
});
