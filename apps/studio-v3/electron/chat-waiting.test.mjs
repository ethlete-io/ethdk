import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readComments } from './comments.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const reply = fileURLToPath(new URL('./fixtures/agent-reply.jsonl', import.meta.url));
const round = fileURLToPath(new URL('./fixtures/round-1.json', import.meta.url));
const key = 'produkt-a';

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail('timed out');
};

const openStudio = (dir) => {
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => dir },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_channel, event) => events.push(event) },
    },
  });

  return { call: (name, request) => handlers.get(name)({}, { key, productId: key, ...request }), events, stop };
};

/** A product whose agent holds its first turn open until `end()` or `die()`; `heard()` is all that the agents were sent. */
const setUp = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-waiting-'));
  const project = join(dir, 'project');
  const folder = join(project, '.ethlete', 'design', key);
  const [bin, log, ending, dying] = ['bin', 'stdin.log', 'ending', 'dying'].map((name) => join(dir, name));
  await mkdir(bin);
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  await writeFile(join(folder, 'start', 'questions.json'), '{ "step": "farben", "questions": [] }');
  await copyFile(round, join(folder, 'start', 'round-1.json'));
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { appendFileSync, existsSync, readFileSync } = require('node:fs');
let open = 0;
process.stdin.on('data', (chunk) => {
  appendFileSync(${JSON.stringify(log)}, chunk);
  open++;
});
setInterval(() => {
  if (!open) return;
  if (existsSync(${JSON.stringify(ending)})) {
    open--;
    process.stdout.write(readFileSync(${JSON.stringify(reply)}, 'utf8'));
  } else if (existsSync(${JSON.stringify(dying)})) {
    require('node:fs').rmSync(${JSON.stringify(dying)});
    process.exit(1);
  }
}, 20);
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${bin}:${previous.path}`;
  process.env.STUDIO_V3_PROJECT = project;
  const studio = openStudio(dir);
  t.after(async () => {
    await studio.stop();
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
    await rm(dir, { recursive: true, maxRetries: 5 });
  });
  const heard = () => readFile(log, 'utf8').catch(() => '');
  const lines = async () =>
    JSON.parse(await readFile(join(folder, 'start', 'chat.json'), 'utf8')).filter(({ kind }) => kind === 'user');
  await studio.call('chat:send', { text: 'Fang an', step: 'farben' });
  await until(async () => (await heard()).includes('Fang an'));

  return { dir, folder, studio, heard, lines, end: () => writeFile(ending, ''), die: () => writeFile(dying, '') };
};

const addPin = async ({ studio, folder }) => {
  await studio.call('comment:add', {
    comment: { step: 'richtung', round: 1, option: 'a', optionName: 'Ruhig', x: 10, y: 20, text: 'Hier mehr Luft' },
  });
  const [pin] = (await readComments(folder)).comments;

  return pin.id;
};

const seen = ({ text, waits, comments }) => [text, waits ?? false, comments?.map((comment) => comment.text) ?? []];
const steps = { 'the same step': 'farben', 'another step': 'richtung' };

for (const [name, step] of Object.entries(steps)) {
  test(`what is sent on ${name} while a turn is open is in the chat before a pin counts as sent, and after a close`, async (t) => {
    const setup = await setUp(t);
    const { dir, folder, studio, heard, lines } = setup;
    const id = await addPin(setup);
    const sending = [studio.call('chat:send', { text: 'Bitte so', step, commentIds: [id] })];
    await until(async () => (await readComments(folder)).comments[0].sentAt !== null);
    const atMark = await lines();
    sending.push(studio.call('chat:send', { text: 'Und ruhiger', step }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    await studio.stop();
    await Promise.all(sending);

    assert.deepEqual(atMark.map(seen).at(-1), ['Bitte so', true, ['Hier mehr Luft']]);
    assert.equal((await heard()).includes('Hier mehr Luft'), false);

    const reopened = openStudio(dir);
    try {
      await reopened.call('product:watch', {});
      const { items } = reopened.events.find(({ type }) => type === 'history');
      assert.deepEqual(items.filter(({ kind }) => kind === 'user').map(seen), [
        ['Fang an', false, []],
        ['Bitte so', true, ['Hier mehr Luft']],
        ['Und ruhiger', true, []],
      ]);
    } finally {
      await reopened.stop();
    }
  });

  test(`a message that waited on ${name} reaches the agent once when the open turn ends`, async (t) => {
    const setup = await setUp(t);
    const { studio, heard, lines } = setup;
    const id = await addPin(setup);
    const sending = studio.call('chat:send', { text: 'Bitte so', step, commentIds: [id] });
    await new Promise((resolve) => setTimeout(resolve, 200));
    await setup.end();
    await sending;
    await until(async () => (await heard()).includes('Hier mehr Luft'));

    assert.equal((await heard()).split('Hier mehr Luft').length, 2);
    await until(async () => !(await lines()).some(({ waits }) => waits));
    assert.deepEqual((await lines()).map(seen), [
      ['Fang an', false, []],
      ['Bitte so', false, ['Hier mehr Luft']],
    ]);
  });
}

test('a message that waited for an agent that died says that the agent did not get it', async (t) => {
  const setup = await setUp(t);
  const { studio, heard, lines } = setup;
  await studio.call('chat:send', { text: 'Bitte so', step: 'farben' });
  await setup.die();
  await until(() => studio.events.some(({ type }) => type === 'error'));

  assert.match(studio.events.find(({ type }) => type === 'error').text, /Wartende Nachrichten kamen nicht an/);
  assert.equal((await heard()).includes('Bitte so'), false);
  assert.deepEqual((await lines()).map(seen), [
    ['Fang an', false, []],
    ['Bitte so', true, []],
  ]);
});
