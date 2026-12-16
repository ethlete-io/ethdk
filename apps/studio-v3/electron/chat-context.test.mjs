import assert from 'node:assert/strict';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { registerStudioIpc } from './studio-ipc.mjs';

const fixture = fileURLToPath(new URL('./fixtures/agent-reply.jsonl', import.meta.url));
const roundFixture = fileURLToPath(new URL('./fixtures/round-1.json', import.meta.url));

let dir;
let project;
let stdinLog;
const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'studio-v3-context-'));
  const bin = join(dir, 'bin');
  project = join(dir, 'project');
  stdinLog = join(dir, 'stdin.log');
  await mkdir(bin);
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs');
process.stdin.on('data', (chunk) => {
  appendFileSync(${JSON.stringify(stdinLog)}, chunk);
  process.stdout.write(readFileSync(${JSON.stringify(fixture)}, 'utf8'));
});
setInterval(() => undefined, 1000);
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  process.env.PATH = `${bin}:${previous.path}`;
  process.env.STUDIO_V3_PROJECT = project;
});

after(async () => {
  process.env.PATH = previous.path;
  if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
  else process.env.STUDIO_V3_PROJECT = previous.project;
  await rm(dir, { recursive: true });
});

const productWithRound = async (id) => {
  const folder = join(project, '.ethlete', 'design', id);
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'product.json'), JSON.stringify({ name: id }));
  await writeFile(join(folder, 'start', 'questions.json'), '{ "step": "richtung", "questions": [] }');
  await copyFile(roundFixture, join(folder, 'start', 'round-1.json'));

  return folder;
};

const openStudio = () => {
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => dir },
    window: { isDestroyed: () => false, webContents: { send: (_channel, event) => events.push(event) } },
  });

  return { call: (name, request) => handlers.get(name)({}, request), events, stop };
};

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail('timed out');
};

const kindsOf = async (folder) =>
  JSON.parse(await readFile(join(folder, 'start', 'chat.json'), 'utf8'))
    .filter((item) => item.kind !== 'agent')
    .map((item) => [item.kind, item.text]);

test('an adopt is logged as a Studio event, a typed message as the person’s', async () => {
  const folder = await productWithRound('salbei');
  const studio = openStudio();
  try {
    await studio.call('option:adopt', {
      key: 'salbei',
      productId: 'salbei',
      step: 'richtung',
      round: 1,
      id: 'a',
      text: 'Richtung „Ruhiger Salbei“ übernommen.',
    });
    await until(() => studio.events.some((event) => event.type === 'busy' && !event.busy));
    await studio.call('chat:send', { key: 'salbei', productId: 'salbei', text: 'Wärmer', step: 'farben' });

    const kinds = await kindsOf(folder);
    assert.deepEqual(kinds[0], ['event', 'Richtung „Ruhiger Salbei“ übernommen.']);
    assert.deepEqual(kinds.at(-1), ['user', 'Wärmer']);
  } finally {
    studio.stop();
  }
});

test('a send carries the state Studio shows to the agent, the chat log keeps only the text', async () => {
  const folder = await productWithRound('kontext');
  const studio = openStudio();
  try {
    await studio.call('chat:send', {
      key: 'kontext',
      productId: 'kontext',
      text: 'weiter',
      step: 'richtung',
      context: 'Richtung „Ruhiger Salbei“ aus Runde 1',
    });
    let log = '';
    await until(async () => (log = await readFile(stdinLog, 'utf8').catch(() => '')).includes('weiter'));

    assert.match(log, /Gezeigt in Studio: Richtung „Ruhiger Salbei“ aus Runde 1\.\\n\\nweiter/);
    assert.deepEqual((await kindsOf(folder)).at(-1), ['user', 'weiter']);
  } finally {
    studio.stop();
  }
});
