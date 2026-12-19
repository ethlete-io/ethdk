import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { writeAgentSettings } from './agent-settings.mjs';
import { resumeKeyOf } from './agent-session.mjs';
import { codexExitErrorOf, codexParserOf } from './codex-json.mjs';
import { lineSplitterOf } from './stream-json.mjs';
import { storeBase } from './sdk-base.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const fixtureOf = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const read = (name) => readFile(fixtureOf(name), 'utf8');
const CAPTURED_ROOT = '/tmp/codex-capture/project';
const THREAD = '01a286dc-5bff-7af3-a45c-3d37f4ad786f';

const eventsOf = (text, prefix = 'p') => {
  const split = lineSplitterOf();
  const parse = codexParserOf({ prefix });

  return split(text).flatMap(parse);
};

test('a real first Codex turn maps to thread, text, write and one turn-end', async () => {
  const events = eventsOf(await read('codex-first-turn.jsonl'));

  assert.deepEqual(events, [
    { type: 'thread', id: THREAD },
    { type: 'text', id: 'p:1:item_0', text: 'Ich lege die Datei mit dem Datei-Werkzeug an.' },
    { type: 'tool', id: 'p:1:item_1:0', name: 'Write', path: `${CAPTURED_ROOT}/frischling/product.json` },
    { type: 'tool-result', id: 'p:1:item_1:0', error: false },
    {
      type: 'text',
      id: 'p:1:item_2',
      text: 'Die Datei `frischling/product.json` wurde mit dem gewünschten Inhalt angelegt.',
    },
    { type: 'turn-end', error: null },
  ]);
});

test('a real resumed Codex turn maps the edit and the shell command to tools', async () => {
  const events = eventsOf(await read('codex-resumed-turn.jsonl'));

  assert.deepEqual(
    events.filter((event) => event.type === 'tool'),
    [
      { type: 'tool', id: 'p:1:item_1:0', name: 'Edit', path: `${CAPTURED_ROOT}/frischling/product.json` },
      { type: 'tool', id: 'p:1:item_2', name: 'Bash', path: null },
    ],
  );
  assert.deepEqual(
    events.filter((event) => event.type === 'tool-result'),
    [
      { type: 'tool-result', id: 'p:1:item_1:0', error: false },
      { type: 'tool-result', id: 'p:1:item_2', error: false },
    ],
  );
  assert.equal(events.filter((event) => event.type === 'turn-end').length, 1);
  assert.deepEqual(events.at(-1), { type: 'turn-end', error: null });
});

test('two processes of one thread never share a message id', async () => {
  const first = eventsOf(await read('codex-first-turn.jsonl'), 'a').filter((event) => event.type === 'text');
  const second = eventsOf(await read('codex-resumed-turn.jsonl'), 'b').filter((event) => event.type === 'text');
  const ids = new Set(first.map((event) => event.id));

  assert.ok(second.every((event) => !ids.has(event.id)));
});

test('a real bad-model run ends with one failed turn naming the model', async () => {
  const events = eventsOf(await read('codex-bad-model.jsonl'));
  const ends = events.filter((event) => event.type === 'turn-end');

  assert.equal(ends.length, 1);
  assert.match(ends[0].error, /studio-no-such-model/);
  assert.doesNotMatch(ends[0].error, /angemeldet/);
  assert.equal(events.filter((event) => event.type === 'tool' || event.type === 'text').length, 0);
});

test('a Codex exit names the login per CLI and keeps other failures distinct', async () => {
  const settings = { cli: 'codex' };
  const login = codexExitErrorOf({ stderr: await read('codex-not-logged-in.stderr.txt'), code: 1, settings });
  const thread = codexExitErrorOf({ stderr: await read('codex-unknown-thread.stderr.txt'), code: 1, settings });

  assert.match(login, /Codex ist nicht angemeldet/);
  assert.match(login, /`codex login`/);
  assert.doesNotMatch(thread, /angemeldet/);
  assert.match(thread, /Code 1.*no rollout found/);
});

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail('timed out');
};

const FAKE_CODEX = (seen, fixtures) => `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
let stdin = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => (stdin += chunk)).on('end', () => {
  const argv = process.argv.slice(2);
  fs.appendFileSync(${JSON.stringify(seen)}, JSON.stringify({ argv, stdin, cwd: process.cwd() }) + '\\n');
  if (process.env.FAKE_CODEX_LOGGED_OUT) {
    process.stderr.write(fs.readFileSync(path.join(${JSON.stringify(fixtures)}, 'codex-not-logged-in.stderr.txt'), 'utf8'));
    process.exit(1);
  }
  const root = argv.includes('-C') ? argv[argv.indexOf('-C') + 1] : process.cwd();
  const name = argv.includes('resume') ? 'codex-resumed-turn.jsonl' : 'codex-first-turn.jsonl';
  fs.mkdirSync(path.join(root, 'frischling'), { recursive: true });
  fs.writeFileSync(path.join(root, 'frischling', 'product.json'), '{ "name": "Frischling" }');
  const lines = fs.readFileSync(path.join(${JSON.stringify(fixtures)}, name), 'utf8').replaceAll(${JSON.stringify(CAPTURED_ROOT)}, root);
  process.stdout.write(lines);
});
`;

const FAKE_CLAUDE = (seen) => `#!/usr/bin/env node
require('node:fs').appendFileSync(${JSON.stringify(seen)}, JSON.stringify({ argv: process.argv.slice(2) }) + '\\n');
setInterval(() => undefined, 1000);
`;

const studioWith = async (settings, { product = true } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-codex-'));
  const bin = join(dir, 'bin');
  const project = join(dir, 'project');
  const design = join(project, '.ethlete', 'design');
  const seen = { codex: join(dir, 'codex.jsonl'), claude: join(dir, 'claude.jsonl') };
  await mkdir(bin);
  await mkdir(design, { recursive: true });
  if (product) {
    await mkdir(join(design, 'frischling'));
    await writeFile(join(design, 'frischling', 'product.json'), '{ "name": "Frischling" }');
  }
  await writeFile(join(bin, 'codex'), FAKE_CODEX(seen.codex, new URL('./fixtures', import.meta.url).pathname));
  await writeFile(join(bin, 'claude'), FAKE_CLAUDE(seen.claude));
  await chmod(join(bin, 'codex'), 0o755);
  await chmod(join(bin, 'claude'), 0o755);
  await writeAgentSettings(join(dir, 'studio-v3-agent.json'), settings);
  const previous = { ...process.env };
  process.env.PATH = `${bin}:${previous.PATH}`;
  process.env.STUDIO_V3_PROJECT = project;
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => dir },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
    },
  });
  const lines = (path) =>
    readFile(path, 'utf8').then(
      (text) =>
        text
          .trim()
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line)),
      () => [],
    );

  return {
    design,
    events,
    codexRuns: () => lines(seen.codex),
    claudeRuns: () => lines(seen.claude),
    call: (name, request) => handlers.get(name)({}, request),
    close: () => {
      stop();
      process.env = previous;
    },
  };
};

test('cli codex runs codex exec with the Studio instructions, then resumes its thread', async () => {
  const studio = await studioWith({ cli: 'codex', codexModel: 'gpt-test', model: 'opus' });
  try {
    const ended = () => studio.events.filter((event) => event.type === 'busy' && !event.busy).length;
    await studio.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Hallo' });
    await until(() => ended() === 1);
    await studio.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Weiter' });
    await until(() => ended() === 2);
    const [first, second] = await studio.codexRuns();
    const folder = join(studio.design, 'frischling');

    assert.deepEqual(await studio.claudeRuns(), []);
    assert.deepEqual(first.argv.slice(0, 2), ['exec', '--json']);
    assert.equal(first.argv[first.argv.indexOf('-C') + 1], folder);
    assert.equal(first.argv[first.argv.indexOf('--sandbox') + 1], 'workspace-write');
    assert.ok(first.argv.includes('approval_policy="never"'));
    assert.ok(first.argv.includes('--skip-git-repo-check'));
    assert.equal(first.argv[first.argv.indexOf('-m') + 1], 'gpt-test');
    assert.equal(first.argv.at(-1), '-');
    assert.match(first.stdin, /^# Your job in Ethlete Studio/);
    assert.match(first.stdin, /Hallo$/);
    assert.deepEqual(second.argv.slice(0, 3), ['exec', 'resume', '--json']);
    assert.ok(second.argv.includes('sandbox_mode="workspace-write"'));
    assert.deepEqual(second.argv.slice(-2), [THREAD, '-']);
    assert.equal(second.cwd, folder);
    assert.doesNotMatch(second.stdin, /Your job in Ethlete Studio/);
    assert.match(second.stdin, /Weiter$/);
    const stored = JSON.parse(await readFile(join(folder, 'start', 'agent-sessions.json'), 'utf8'));
    assert.deepEqual(stored, { [resumeKeyOf({ step: 'fragen', settings: { cli: 'codex' } })]: THREAD });
    const texts = studio.events.filter((event) => event.type === 'text');
    assert.equal(texts.length, 4);
    assert.equal(new Set(texts.map((event) => event.id)).size, 4);
  } finally {
    studio.close();
  }
});

test('cli claude runs claude, never codex', async () => {
  const studio = await studioWith({ cli: 'claude' });
  try {
    await studio.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Hallo' });
    await until(async () => (await studio.claudeRuns()).length === 1);

    assert.deepEqual(await studio.codexRuns(), []);
  } finally {
    studio.close();
  }
});

test('a Codex draft binds the product its file change creates', async () => {
  const studio = await studioWith({ cli: 'codex' }, { product: false });
  try {
    await studio.call('chat:send', { key: 'draft-1', productId: null, text: 'Neues Produkt' });
    await until(() => studio.events.some((event) => event.type === 'product'));

    assert.equal(studio.events.find((event) => event.type === 'product').productId, 'frischling');
  } finally {
    studio.close();
  }
});

test('a logged-out Codex ends the send with the codex login hint', async () => {
  const studio = await studioWith({ cli: 'codex' });
  process.env.FAKE_CODEX_LOGGED_OUT = '1';
  try {
    await studio.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Hallo' });
    await until(() => studio.events.some((event) => event.type === 'error'));

    assert.match(studio.events.find((event) => event.type === 'error').text, /`codex login`/);
    assert.ok(studio.events.some((event) => event.type === 'busy' && !event.busy));
  } finally {
    studio.close();
  }
});

test('a missing codex executable says so and names codex', async () => {
  const studio = await studioWith({ cli: 'codex' });
  process.env.PATH = '/nonexistent';
  try {
    await studio.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Hallo' });
    await until(() => studio.events.some((event) => event.type === 'error'));

    assert.match(studio.events.find((event) => event.type === 'error').text, /Der Befehl `codex` wurde nicht gefunden/);
  } finally {
    studio.close();
  }
});

test('a new chat is bound to its product before the project list shows that product', async () => {
  const studio = await studioWith({ cli: 'codex' }, { product: false });
  try {
    await studio.call('chat:start', { key: 'new-1', base: 'sdk' });
    await until(() => studio.events.some((event) => event.type === 'product'));

    const bound = studio.events.findIndex((event) => event.type === 'product');
    const listed = studio.events.findIndex(
      (event) => event.type === 'project' && event.project.products.some((product) => product.id === 'frischling'),
    );
    assert.ok(listed === -1 || bound < listed);
  } finally {
    studio.close();
  }
});

test('reopening a product whose colour round has no palette left says so in German', async () => {
  const studio = await studioWith({ cli: 'claude' });
  try {
    const failing = {
      primary: '#4e6b45',
      accent: '#b5733a',
      background: '#f6f4ee',
      surface: '#e8e3d5',
      border: '#d3ccbb',
      text: '#23281f',
      textMuted: '#555c4e',
      success: '#3f7a3a',
      warning: '#a35f00',
      danger: '#b3261e',
    };
    const folder = join(studio.design, 'frischling');
    await mkdir(join(folder, 'start'), { recursive: true });
    await storeBase(studio.design, 'frischling', 'sdk');
    await writeFile(
      join(folder, 'start', 'colors-round-1.json'),
      JSON.stringify({
        replies: ['x'],
        palettes: ['a', 'b'].map((id) => ({ id, name: id, why: 'x', colors: failing })),
      }),
    );
    await studio.call('product:watch', { key: 'frischling', productId: 'frischling' });
    await until(() => studio.events.some((event) => event.type === 'start'));

    const lines = studio.events.filter((event) => event.type === 'error').map((event) => event.text);
    assert.ok(
      lines.some((text) => /Farbrunde 1/u.test(text)),
      lines.join('|'),
    );
  } finally {
    studio.close();
  }
});
