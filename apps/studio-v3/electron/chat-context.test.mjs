import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { writeFiles } from './fixtures/section-pick.mjs';
import { firstPageFiles } from './fixtures/first-page-look.mjs';
import { fileURLToPath } from 'node:url';
import { registerStudioIpc } from './studio-ipc.mjs';

const fixture = fileURLToPath(new URL('./fixtures/agent-reply.jsonl', import.meta.url));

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
  await writeFile(join(folder, 'start', 'questions.json'), '{ "step": "startseite", "questions": [] }');
  await writeFiles(folder, firstPageFiles());

  return folder;
};

const openStudio = () => {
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
    .filter((item) => !['agent', 'thinking'].includes(item.kind))
    .map((item) => [item.kind, item.text]);

test('an adopt is logged as a Studio event, a typed message as the person’s', async () => {
  const folder = await productWithRound('salbei');
  for (const file of [
    'logo-round-1.json',
    ...['a', 'b', 'c'].flatMap((id) => [`logo-round-1-${id}.svg`, `logo-round-1-${id}-small.svg`]),
  ]) {
    const source = file.endsWith('.json') ? file : file.replace(/-1-[abc]/u, '-1-a');
    await copyFile(new URL(`./fixtures/${source}`, import.meta.url), join(folder, 'start', file));
  }
  const studio = openStudio();
  try {
    await studio.call('option:adopt', {
      key: 'salbei',
      productId: 'salbei',
      step: 'logo',
      round: 1,
      id: 'a',
      text: 'Logo „Ruhiger Salbei“ übernommen.',
    });
    await until(() => studio.events.some((event) => event.type === 'busy' && !event.busy));
    await studio.call('chat:send', { key: 'salbei', productId: 'salbei', text: 'Wärmer', step: 'farben' });

    const kinds = await kindsOf(folder);
    assert.deepEqual(kinds[0], ['event', 'Logo „Ruhiger Salbei“ übernommen.']);
    assert.deepEqual(kinds.at(-1), ['user', 'Wärmer']);
  } finally {
    await studio.stop();
  }
});

test('the words Studio puts before a wish reach the agent only; the chat keeps the person’s words and the section', async () => {
  const folder = await productWithRound('ersetzen');
  const studio = openStudio();
  try {
    await studio.call('chat:send', {
      key: 'ersetzen',
      productId: 'ersetzen',
      text: 'ein Terminkalender',
      lead: 'Stattdessen:',
      about: 'Startseite › Vorteile',
      step: 'startseite',
      context: 'Startseite › Vorteile',
    });
    await until(async () =>
      (await readFile(stdinLog, 'utf8').catch(() => '')).includes('Stattdessen: ein Terminkalender'),
    );

    const [asked] = JSON.parse(await readFile(join(folder, 'start', 'chat.json'), 'utf8')).filter(
      ({ kind }) => kind === 'user',
    );
    assert.equal(asked.text, 'ein Terminkalender');
    assert.equal(asked.about, 'Startseite › Vorteile');
  } finally {
    await studio.stop();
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
      step: 'logo',
      context: 'Logo „Ruhiger Salbei“ aus Runde 1',
      openRound: 'Runde 1 mit „Ruhiger Salbei“, „Zweite“',
    });
    let log = '';
    await until(async () => (log = await readFile(stdinLog, 'utf8').catch(() => '')).includes('weiter'));

    assert.match(
      log,
      /Offen in Studio: Runde 1 mit „Ruhiger Salbei“, „Zweite“\.\\n\\nGezeigt in Studio: Logo „Ruhiger Salbei“ aus Runde 1\.\\n\\nweiter/,
    );
    assert.deepEqual((await kindsOf(folder)).at(-1), ['user', 'weiter']);
  } finally {
    await studio.stop();
  }
});

test('comment drafts reach the agent only with the send, as one message with every comment', async () => {
  const folder = await productWithRound('entwuerfe');
  const studio = openStudio();
  const base = { key: 'entwuerfe', productId: 'entwuerfe' };
  const place = { step: 'logo', round: 1, option: 'a', optionName: 'Ruhiger Salbei', section: null };
  try {
    for (const [x, y, text] of [
      [10, 20, 'Zu blass'],
      [30, 40, 'Mehr Luft'],
      [50, 60, 'Anderes Grün'],
    ]) {
      await studio.call('comment:add', { ...base, comment: { ...place, x, y, text } });
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    const before = (await readFile(stdinLog, 'utf8').catch(() => '')).split('\n').length - 1;
    const drafts = (await readdir(join(folder, 'comments'))).map((file) => file.replace('.json', ''));
    await new Promise((resolve) => setTimeout(resolve, 200));

    assert.equal(drafts.length, 3);
    assert.equal((await readFile(stdinLog, 'utf8')).split('\n').length - 1, before);
    assert.deepEqual(await kindsOf(folder).catch(() => []), []);

    await studio.call('chat:send', { ...base, text: '', step: 'logo', commentIds: drafts });
    let log = '';
    await until(async () => (log = await readFile(stdinLog, 'utf8')).includes('Anderes'));
    const lines = log.trim().split('\n').slice(before);
    log = lines.join('\n');

    assert.equal(lines.length, 1);
    for (const text of ['Zu blass', 'Mehr Luft', 'Anderes Grün']) assert.match(log, new RegExp(text));
    assert.match(log, /x 10 \/ y 20/);
    assert.match(log, /x 50 \/ y 60/);
    for (const id of drafts) {
      assert.match(await readFile(join(folder, 'comments', `${id}.json`), 'utf8'), /"sentAt": "\d{4}-/);
    }
  } finally {
    await studio.stop();
  }
});

test('a send about a section hands the agent its id beside the readable label, the log keeps only the text', async () => {
  const folder = await productWithRound('abschnitt');
  const studio = openStudio();
  try {
    await studio.call('chat:send', {
      key: 'abschnitt',
      productId: 'abschnitt',
      text: 'Abschnitt lockern',
      step: 'startseite',
      context: 'Startseite › Fragen 2',
      contextSection: 'fragen-2',
    });
    let log = '';
    await until(async () => (log = await readFile(stdinLog, 'utf8').catch(() => '')).includes('Abschnitt lockern'));

    assert.match(log, /Gezeigt in Studio: Startseite › Fragen 2 \(Abschnitt fragen-2\)\.\\n\\nAbschnitt lockern/);
    assert.deepEqual((await kindsOf(folder)).at(-1), ['user', 'Abschnitt lockern']);
  } finally {
    await studio.stop();
  }
});
