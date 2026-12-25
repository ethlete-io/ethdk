import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readChatLog, withQuestions } from './chat-log.mjs';
import { questionSetOf } from './questions.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const fixture = fileURLToPath(new URL('./fixtures/agent-reply.jsonl', import.meta.url));
const questionsFixture = fileURLToPath(new URL('./fixtures/questions.json', import.meta.url));
const REPLY = 'Frischling ist angelegt, eine Zahnpasta-Website klingt toll! Sag mir kurz, was du schon mitbringst.';

const windowOf = (events) => ({
  isDestroyed: () => false,
  webContents: { on: () => undefined, send: (_channel, event) => events.push(event) },
});

const openStudio = (project) => {
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => project },
    window: windowOf(events),
  });
  const call = (name, request) => handlers.get(name)({}, request);

  return { call, events, stop };
};

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail('timed out');
};

test('a reopened product shows the earlier chat with its answered questions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-history-'));
  const bin = join(dir, 'bin');
  const project = join(dir, 'project');
  const start = join(project, '.ethlete', 'design', 'frischling', 'start');
  await mkdir(bin);
  await mkdir(start, { recursive: true });
  await writeFile(join(project, '.ethlete', 'design', 'frischling', 'product.json'), '{ "name": "Frischling" }');
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { copyFileSync, readFileSync } = require('node:fs');
process.stdin.once('data', () => {
  copyFileSync(${JSON.stringify(questionsFixture)}, 'start/questions.json');
  process.stdout.write(readFileSync(${JSON.stringify(fixture)}, 'utf8'));
});
setInterval(() => undefined, 1000);
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${bin}:${previous.path}`;
  process.env.STUDIO_V3_PROJECT = project;

  const first = openStudio(dir);
  try {
    await first.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Zahnpasta für Erwachsene' });
    await until(() => first.events.some((event) => event.type === 'questions'));
    await first.call('chat:answer', {
      key: 'frischling',
      productId: 'frischling',
      answers: { audience: ['erwachsene'], feeling: ['frisch'] },
      text: 'Zielgruppe: Erwachsene',
    });
  } finally {
    await first.stop();
  }

  const second = openStudio(dir);
  try {
    await second.call('product:watch', { key: 'frischling', productId: 'frischling' });
    const history = second.events.find((event) => event.type === 'history');

    assert.deepEqual(
      history?.items
        .filter((item) => item.kind !== 'thinking')
        .map((item) => [item.kind, item.kind === 'questions' ? !!item.answered : item.text]),
      [
        ['user', 'Zahnpasta für Erwachsene'],
        ['agent', REPLY],
        ['questions', true],
      ],
    );
    assert.deepEqual(history?.items.find((item) => item.kind === 'questions')?.answered, {
      audience: ['erwachsene'],
      feeling: ['frisch'],
    });
    assert.equal((await readFile(join(start, 'chat.json'), 'utf8')).includes(REPLY), true);
  } finally {
    await second.stop();
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
    await rm(dir, { recursive: true });
  }
});

test('a single-choice question with two recommendations goes back to the agent', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-refusal-'));
  const bin = join(dir, 'bin');
  const project = join(dir, 'project');
  const start = join(project, '.ethlete', 'design', 'frischling', 'start');
  const stdinLog = join(dir, 'stdin.log');
  const invalid = JSON.parse(await readFile(questionsFixture, 'utf8'));
  invalid.questions[1].choice = 'single';
  await mkdir(bin);
  await mkdir(start, { recursive: true });
  await writeFile(join(project, '.ethlete', 'design', 'frischling', 'product.json'), '{ "name": "Frischling" }');
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { appendFileSync, readFileSync, writeFileSync } = require('node:fs');
let turns = 0;
process.stdin.on('data', (chunk) => {
  appendFileSync(${JSON.stringify(stdinLog)}, chunk);
  if (turns++ > 0) return;
  writeFileSync('start/questions.json', ${JSON.stringify(JSON.stringify(invalid))});
  process.stdout.write(readFileSync(${JSON.stringify(fixture)}, 'utf8'));
});
setInterval(() => undefined, 1000);
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${bin}:${previous.path}`;
  process.env.STUDIO_V3_PROJECT = project;

  const studio = openStudio(dir);
  try {
    await studio.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Zahnpasta für Erwachsene' });
    const logged = () => readFile(stdinLog, 'utf8').catch(() => '');
    let log = '';
    await until(() => {
      void logged().then((text) => (log = text));

      return log.includes('Einzelauswahl');
    });

    assert.match(
      log,
      /Studio kann diese Dateien nicht lesen:\\nstart\/questions.json ist ungültig: Frage \\"feeling\\" ist Einzelauswahl/,
    );
    assert.equal(
      studio.events.some((event) => event.type === 'questions'),
      false,
    );
  } finally {
    await studio.stop();
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
    await rm(dir, { recursive: true });
  }
});

test('an unanswered question saved in an older form is not shown twice on reopen', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-old-question-'));
  const path = join(dir, 'chat.json');
  const set = questionSetOf(await readFile(questionsFixture, 'utf8'));
  const saved = { ...set, questions: set.questions.map((question) => ({ ...question, freeText: false })) };
  await writeFile(path, JSON.stringify([{ kind: 'questions', id: 'q1', set: saved, answered: null }]));
  try {
    const items = await readChatLog(path);

    assert.deepEqual(items[0].set, set);
    assert.equal(withQuestions(items, set).length, 1);
  } finally {
    await rm(dir, { recursive: true });
  }
});
