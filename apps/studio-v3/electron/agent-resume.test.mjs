import './fixtures/agent-free-path.mjs';
import { holdWrites } from './fixtures/write-gate.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { instructionsOf } from './agent-process.mjs';
import { agentAccountOf, chatSummaryOf, resumeKeyOf, storedSessionIdsOf, storeSessionIds } from './agent-session.mjs';
import { writeAgentSettings } from './agent-settings.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const CAPTURED_ROOT = '/tmp/codex-capture/project';
const CAPTURED_CLAUDE_ROOT = '/project/.ethlete/design';
const THREAD = '01a286dc-5bff-7af3-a45c-3d37f4ad786f';

test('the resume key holds the step, the CLI and the effective account, never the model', () => {
  const env = { CLAUDE_CONFIG_DIR: '/inherited', CODEX_HOME: '/codex-home' };

  assert.equal(agentAccountOf({ cli: 'claude' }, {}), '');
  assert.equal(agentAccountOf({ cli: 'claude' }, env), '/inherited');
  assert.equal(agentAccountOf({ cli: 'claude', claudeConfigDir: '/set' }, env), '/set');
  assert.equal(agentAccountOf({ cli: 'codex', claudeConfigDir: '/set' }, env), '/codex-home');
  assert.equal(agentAccountOf({ cli: 'codex' }, {}), '');
  assert.equal(
    resumeKeyOf({ step: 'farben', settings: { cli: 'claude', model: 'opus' }, env: {} }),
    resumeKeyOf({ step: 'farben', settings: { cli: 'claude', model: 'haiku' }, env: {} }),
  );
  const keys = [
    resumeKeyOf({ step: 'farben', settings: { cli: 'claude' }, env: {} }),
    resumeKeyOf({ step: 'logo', settings: { cli: 'claude' }, env: {} }),
    resumeKeyOf({ step: 'farben', settings: { cli: 'codex' }, env: {} }),
    resumeKeyOf({ step: 'farben', settings: { cli: 'claude', claudeConfigDir: '/a' }, env: {} }),
    resumeKeyOf({ step: 'farben', settings: { cli: 'codex' }, env: { CODEX_HOME: '/a' } }),
    resumeKeyOf({ step: 'a:b', settings: { cli: 'claude', claudeConfigDir: '/x' }, env: {} }),
    resumeKeyOf({ step: 'b', settings: { cli: 'claude', claudeConfigDir: '/x:a' }, env: {} }),
  ];
  assert.equal(new Set(keys).size, keys.length);
});

test('stored resume ids drop the old key shapes, and a null id forgets its key', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-v3-resume-ids-'));
  try {
    const claude = resumeKeyOf({ step: 'fragen', settings: { cli: 'claude' }, env: {} });
    const codex = resumeKeyOf({ step: 'fragen', settings: { cli: 'codex' }, env: {} });
    await mkdir(join(folder, 'start'));
    await writeFile(
      join(folder, 'start', 'agent-sessions.json'),
      JSON.stringify({ fragen: 'old-claude', 'codex:fragen': 'old-codex', [claude]: 'c1' }),
    );

    assert.deepEqual(await storedSessionIdsOf(folder), { [claude]: 'c1' });
    await storeSessionIds(folder, { [codex]: 't1', [claude]: null });
    assert.deepEqual(JSON.parse(await readFile(join(folder, 'start', 'agent-sessions.json'), 'utf8')), {
      [codex]: 't1',
    });
  } finally {
    await rm(folder, { recursive: true });
  }
});

test('the chat summary keeps the last visible turns, capped', () => {
  assert.equal(chatSummaryOf([]), null);
  assert.equal(chatSummaryOf([{ kind: 'questions', id: 'q', set: { questions: [] } }]), null);
  const items = Array.from({ length: 30 }, (_, at) => ({
    kind: at % 2 ? 'agent' : 'user',
    id: String(at),
    text: `Nachricht ${at} ${'x'.repeat(at === 29 ? 2000 : 10)}`,
  }));
  const summary = chatSummaryOf([...items, { kind: 'event', id: 'e', text: 'Richtung übernommen.' }]);
  const lines = summary.split('\n');

  assert.match(lines[0], /neuen Sitzung/);
  assert.equal(lines.at(-1), 'Studio: Richtung übernommen.');
  assert.ok(lines.length <= 13);
  assert.ok(summary.length < 4400);
  assert.ok(!summary.includes('Nachricht 0 '));
  assert.ok(lines.some((line) => line.startsWith('Agent: Nachricht 29') && line.endsWith('…') && line.length < 700));
});

const FAKE_CLAUDE = (log, agentReply) => `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const argv = process.argv.slice(2);
const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
if (process.env.FAKE_CLAUDE_FAIL && flag('--resume')) {
  process.stderr.write('connection reset\\n');
  process.exit(1);
}
if (process.env.FAKE_CLAUDE_UNKNOWN && flag('--resume')) {
  process.stderr.write('No conversation found with session ID: ' + flag('--resume') + '\\n');
  process.exit(1);
}
let n = 0;
let rest = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  rest += chunk;
  const lines = rest.split('\\n');
  rest = lines.pop();
  for (const line of lines.filter(Boolean)) {
    const text = JSON.parse(line).message.content;
    fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({
      cli: 'claude', sessionId: flag('--session-id'), resume: flag('--resume'),
      config: process.env.CLAUDE_CONFIG_DIR ?? null, text, argv,
      login: process.env.CLAUDE_CODE_OAUTH_TOKEN === 'fake-login',
    }) + '\\n');
    if (!fs.existsSync('product.json')) {
      fs.mkdirSync('frischling', { recursive: true });
      fs.writeFileSync(path.join('frischling', 'product.json'), '{ "name": "Frischling" }');
      process.stdout.write(fs.readFileSync(${JSON.stringify(agentReply)}, 'utf8').replaceAll(${JSON.stringify(CAPTURED_CLAUDE_ROOT)}, process.cwd()));
      continue;
    }
    const id = 'msg_' + process.pid + '_' + ++n;
    if (process.env.FAKE_TOOL) {
      process.stdout.write(JSON.stringify({ type: 'assistant', message: { id: id + '_tool', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_' + id, name: 'WebFetch', input: {} }] } }) + '\\n');
    }
    setTimeout(() => {
      process.stdout.write(JSON.stringify({ type: 'assistant', message: { id, role: 'assistant', content: [{ type: 'text', text: 'Claude antwortet.' }] } }) + '\\n');
      process.stdout.write(JSON.stringify({ type: 'result', is_error: false, result: 'ok' }) + '\\n');
    }, Number(process.env.FAKE_DELAY ?? 0));
  }
});
setInterval(() => undefined, 1000);
`;

const FAKE_CODEX = (log, fixtures) => `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
let stdin = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => (stdin += chunk)).on('end', () => {
  const argv = process.argv.slice(2);
  const resume = argv.includes('resume') ? argv.at(-2) : null;
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ cli: 'codex', resume, text: stdin }) + '\\n');
  if (resume && process.env.FAKE_CODEX_FAIL) {
    process.stderr.write('connection reset\\n');
    process.exit(1);
  }
  if (resume && process.env.FAKE_CODEX_UNKNOWN) {
    process.stderr.write(fs.readFileSync(path.join(${JSON.stringify(fixtures)}, 'codex-unknown-thread.stderr.txt'), 'utf8'));
    process.exit(1);
  }
  const root = argv.includes('-C') ? argv[argv.indexOf('-C') + 1] : process.cwd();
  if (!fs.existsSync(path.join(root, 'product.json'))) {
    fs.mkdirSync(path.join(root, 'frischling'), { recursive: true });
    fs.writeFileSync(path.join(root, 'frischling', 'product.json'), '{ "name": "Frischling" }');
  }
  const name = resume ? 'codex-resumed-turn.jsonl' : 'codex-first-turn.jsonl';
  setTimeout(() => process.stdout.write(fs.readFileSync(path.join(${JSON.stringify(fixtures)}, name), 'utf8').replaceAll(${JSON.stringify(CAPTURED_ROOT)}, root)), Number(process.env.FAKE_DELAY ?? 0));
});
`;

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail('timed out');
};

const studioWith = async ({ product = true, dialog = {} } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-resume-'));
  const bin = join(dir, 'bin');
  const design = join(dir, 'project', '.ethlete', 'design');
  const log = join(dir, 'turns.jsonl');
  await mkdir(bin);
  await mkdir(design, { recursive: true });
  if (product) {
    await mkdir(join(design, 'frischling'));
    await writeFile(join(design, 'frischling', 'product.json'), '{ "name": "Frischling" }');
  }
  await writeFile(join(bin, 'claude'), FAKE_CLAUDE(log, fixture('agent-reply.jsonl')));
  await writeFile(join(bin, 'codex'), FAKE_CODEX(log, fileURLToPath(new URL('./fixtures', import.meta.url))));
  await chmod(join(bin, 'claude'), 0o755);
  await chmod(join(bin, 'codex'), 0o755);
  const previous = { ...process.env };
  delete process.env.CLAUDE_CONFIG_DIR;
  delete process.env.CODEX_HOME;
  process.env.PATH = `${bin}:${previous.PATH}`;
  process.env.STUDIO_V3_PROJECT = join(dir, 'project');
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog,
    app: { getPath: () => dir },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
    },
  });
  const call = (name, request) => handlers.get(name)({}, request);
  const turns = () => readFile(log, 'utf8').then(completeJsonlLines, () => []);
  const ended = () => events.filter((event) => event.type === 'busy' && !event.busy).length;
  const sendAndWait = async (request) => {
    const before = ended();
    await call('chat:send', request);
    await until(() => ended() > before);
  };

  return {
    dir,
    folder: join(design, 'frischling'),
    events,
    turns,
    call,
    sendAndWait,
    useSettings: (settings) => writeAgentSettings(join(dir, 'studio-v3-agent.json'), settings),
    stored: () => storedSessionIdsOf(join(design, 'frischling')),
    close: async () => {
      await stop();
      process.env = previous;
      await rm(dir, { recursive: true, force: true });
    },
  };
};

const product = { key: 'frischling', productId: 'frischling' };

test('a running tool step counts its seconds in the status line before the step ends', async () => {
  const studio = await studioWith();
  process.env.FAKE_TOOL = '1';
  process.env.FAKE_DELAY = '2600';
  try {
    await studio.sendAndWait({ ...product, text: 'Los.' });
    const statuses = studio.events.filter((event) => event.type === 'status').map((event) => event.text);

    assert.deepEqual(statuses.slice(0, 3), [
      'Sieht sich das Vorbild an · 0 s',
      'Sieht sich das Vorbild an · 1 s',
      'Sieht sich das Vorbild an · 2 s',
    ]);
  } finally {
    delete process.env.FAKE_TOOL;
    delete process.env.FAKE_DELAY;
    await studio.close();
  }
});
const claudeKey = (settings = {}) => resumeKeyOf({ step: 'fragen', settings: { cli: 'claude', ...settings }, env: {} });
const codexKey = resumeKeyOf({ step: 'fragen', settings: { cli: 'codex' }, env: {} });

test('Tomflix resumes the Startseite conversation with Claude user customizations disabled', async () => {
  const studio = await studioWith({ product: false });
  const folder = join(studio.dir, 'project', '.ethlete', 'design', 'tomflix');
  const sessionId = '786eb6a3-757b-41bc-9591-44dc6ed32415';
  try {
    await mkdir(join(folder, 'start'), { recursive: true });
    await mkdir(join(folder, 'foundations', 'logo'), { recursive: true });
    await mkdir(join(folder, 'pages', 'start'), { recursive: true });
    await writeFile(join(folder, 'product.json'), '{ "name": "Tomflix" }');
    await writeFile(join(folder, 'foundations', 'logo', 'logo.json'), '{}');
    await writeFile(join(folder, 'pages', 'start', 'page.html'), '<main></main>');
    await writeFile(join(folder, 'start', 'questions.json'), '{ "step": "startseite", "questions": [] }');
    await writeFile(
      join(folder, 'start', 'agent-sessions.json'),
      JSON.stringify({ '["claude","","startseite"]': sessionId }),
    );
    process.env.CLAUDE_CODE_OAUTH_TOKEN = 'fake-login';
    await studio.useSettings({ cli: 'claude', model: 'opus' });
    await studio.sendAndWait({ key: 'tomflix', productId: 'tomflix', text: 'Überarbeite die Startseite.' });
    const [launch] = await studio.turns();
    const flag = (name) => {
      assert.ok(launch.argv.includes(name), `missing ${name}`);

      return launch.argv[launch.argv.indexOf(name) + 1];
    };

    assert.equal(launch.resume, sessionId);
    assert.ok(launch.argv.includes('--safe-mode'), 'Claude must disable user customizations');
    assert.equal(flag('--setting-sources'), 'user');
    assert.equal(flag('--append-system-prompt'), instructionsOf(false, 'startseite'));
    assert.equal(flag('--system-prompt-snapshot'), 'off', 'a resumed chat must get the prompt of this launch');
    assert.equal(launch.argv.includes('--system-prompt'), false);
    assert.deepEqual(JSON.parse(flag('--settings')), {
      env: { CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' },
    });
    assert.equal(launch.config, null);
    assert.equal(launch.login, true);
    assert.equal(flag('--model'), 'opus');
  } finally {
    await studio.close();
  }
});

test('a Codex draft keeps its thread when it binds to its product', async () => {
  const studio = await studioWith({ product: false });
  try {
    await studio.useSettings({ cli: 'codex' });
    await studio.sendAndWait({ key: 'draft-1', productId: null, text: 'Neues Produkt' });
    await until(() => studio.events.some((event) => event.type === 'product'));

    await until(async () => (await studio.stored())[codexKey] === THREAD);
  } finally {
    await studio.close();
  }
});

test('a Claude draft keeps its session when it binds to its product', async () => {
  const studio = await studioWith({ product: false });
  try {
    await studio.useSettings({ cli: 'claude' });
    await studio.sendAndWait({ key: 'draft-1', productId: null, text: 'Neues Produkt' });
    await until(() => studio.events.some((event) => event.type === 'product'));
    const [first] = await studio.turns();

    await until(async () => (await studio.stored())[claudeKey()] === first.sessionId);
  } finally {
    await studio.close();
  }
});

test('Claude, then Codex, then Claude resumes the first Claude session and keeps the chat', async () => {
  const studio = await studioWith();
  try {
    await studio.useSettings({ cli: 'claude' });
    await studio.sendAndWait({ ...product, text: 'Eins' });
    await studio.useSettings({ cli: 'codex' });
    await studio.sendAndWait({ ...product, text: 'Zwei' });
    await studio.useSettings({ cli: 'claude', model: 'haiku' });
    await studio.sendAndWait({ ...product, text: 'Drei' });
    const [one, two, three] = await studio.turns();

    assert.equal(one.cli, 'claude');
    assert.equal(one.text, 'Eins');
    assert.equal(two.cli, 'codex');
    assert.equal(two.resume, null);
    assert.match(two.text, /^# Your job in Ethlete Studio/);
    assert.match(two.text, /neuen Sitzung.*\nPerson: Eins\nAgent: Claude antwortet\.\n\n---\n\nZwei$/s);
    assert.equal(three.cli, 'claude');
    assert.equal(three.resume, one.sessionId);
    assert.equal(three.text, 'Drei');
    assert.deepEqual(await studio.stored(), { [claudeKey()]: one.sessionId, [codexKey]: THREAD });
    const chat = JSON.parse(await readFile(join(studio.folder, 'start', 'chat.json'), 'utf8'));
    assert.deepEqual(
      chat.filter((item) => item.kind === 'user').map((item) => item.text),
      ['Eins', 'Zwei', 'Drei'],
    );
  } finally {
    await studio.close();
  }
});

test('another Claude config folder starts a fresh session with the chat summary', async () => {
  const studio = await studioWith();
  try {
    await studio.useSettings({ cli: 'claude' });
    await studio.sendAndWait({ ...product, text: 'Eins' });
    await studio.useSettings({ cli: 'claude', claudeConfigDir: '/srv/other-account' });
    await studio.sendAndWait({ ...product, text: 'Zwei' });
    const [one, two] = await studio.turns();

    assert.equal(two.config, '/srv/other-account');
    assert.equal(two.resume, null);
    assert.ok(two.sessionId && two.sessionId !== one.sessionId);
    assert.match(two.text, /\nPerson: Eins\n.*\n\n---\n\nZwei$/s);
    assert.deepEqual(await studio.stored(), {
      [claudeKey()]: one.sessionId,
      [claudeKey({ claudeConfigDir: '/srv/other-account' })]: two.sessionId,
    });
  } finally {
    await studio.close();
  }
});

test('a Codex thread Codex no longer knows is dropped and the send runs once on a fresh thread', async () => {
  const studio = await studioWith();
  try {
    await studio.useSettings({ cli: 'claude' });
    await studio.sendAndWait({ ...product, text: 'Eins' });
    await storeSessionIds(studio.folder, { [codexKey]: '00000000-0000-4000-8000-000000000000' });
    await studio.useSettings({ cli: 'codex' });
    process.env.FAKE_CODEX_UNKNOWN = '1';
    await studio.sendAndWait({ ...product, text: 'Zwei' });
    const [, failed, fresh, ...more] = await studio.turns();

    assert.equal(failed.resume, '00000000-0000-4000-8000-000000000000');
    assert.equal(fresh.resume, null);
    assert.match(fresh.text, /^# Your job in Ethlete Studio/);
    assert.match(fresh.text, /\nPerson: Eins\nAgent: Claude antwortet\.\n\n---\n\nZwei$/s);
    assert.doesNotMatch(fresh.text, /Person: Zwei/);
    assert.deepEqual(more, []);
    assert.equal(
      studio.events.some((event) => event.type === 'error'),
      false,
    );
    assert.equal((await studio.stored())[codexKey], THREAD);
  } finally {
    delete process.env.FAKE_CODEX_UNKNOWN;
    await studio.close();
  }
});

test('a Claude session Claude no longer knows is dropped and the send runs once fresh', async () => {
  const studio = await studioWith();
  try {
    await studio.useSettings({ cli: 'claude' });
    await storeSessionIds(studio.folder, { [claudeKey()]: '00000000-0000-4000-8000-000000000000' });
    process.env.FAKE_CLAUDE_UNKNOWN = '1';
    await studio.sendAndWait({ ...product, text: 'Eins' });
    const [fresh, ...more] = await studio.turns();

    assert.equal(fresh.resume, null);
    assert.equal(fresh.text, 'Eins');
    assert.deepEqual(more, []);
    assert.equal(
      studio.events.some((event) => event.type === 'error'),
      false,
    );
    assert.deepEqual(await studio.stored(), { [claudeKey()]: fresh.sessionId });
  } finally {
    delete process.env.FAKE_CLAUDE_UNKNOWN;
    await studio.close();
  }
});

const busyOf = (studio) => studio.events.filter((event) => event.type === 'busy').map((event) => event.busy);

test('saving agent settings mid-round lets the running round finish before another step starts', async () => {
  const studio = await studioWith();
  try {
    process.env.FAKE_DELAY = '400';
    await mkdir(join(studio.folder, 'start'), { recursive: true });
    await writeFile(join(studio.folder, 'start', 'questions.json'), JSON.stringify({ step: 'farben' }));
    await studio.useSettings({ cli: 'claude' });
    await studio.call('chat:send', { ...product, text: 'Eins' });
    await until(async () => (await studio.turns()).length === 1);
    await studio.useSettings({ cli: 'claude', model: 'haiku' });
    await studio.call('chat:send', { ...product, text: 'Zwei', step: 'richtung' });

    await until(() => studio.events.filter((event) => event.type === 'text').length >= 2);
    const [first, second] = await studio.turns();

    assert.match(first.text, /Eins$/);
    assert.match(second.text, /Zwei$/);
  } finally {
    delete process.env.FAKE_DELAY;
    await studio.close();
  }
});

test('two quick sends on a fresh chat run in one Codex thread', async () => {
  const studio = await studioWith();
  try {
    await studio.useSettings({ cli: 'codex' });
    const before = studio.events.filter((event) => event.type === 'busy' && !event.busy).length;
    await Promise.all([
      studio.call('chat:send', { ...product, text: 'Eins' }),
      studio.call('chat:send', { ...product, text: 'Zwei' }),
    ]);
    await until(() => studio.events.filter((event) => event.type === 'busy' && !event.busy).length > before);
    await until(async () => (await studio.turns()).length === 2);
    const [, second] = await studio.turns();

    assert.equal(second.resume, THREAD);
    assert.equal((await studio.stored())[codexKey], THREAD);
  } finally {
    await studio.close();
  }
});

test('two quick sends on a fresh chat run in one Claude session', async () => {
  const studio = await studioWith();
  try {
    await studio.useSettings({ cli: 'claude' });
    await Promise.all([
      studio.call('chat:send', { ...product, text: 'Eins' }),
      studio.call('chat:send', { ...product, text: 'Zwei' }),
    ]);
    await until(async () => (await studio.turns()).length === 2);
    const [first, second] = await studio.turns();

    assert.equal(second.sessionId, first.sessionId);
    assert.deepEqual(await studio.stored(), { [claudeKey()]: first.sessionId });
  } finally {
    await studio.close();
  }
});

test('a start failure keeps the stored Codex thread', async () => {
  const studio = await studioWith();
  try {
    await studio.useSettings({ cli: 'codex' });
    await studio.sendAndWait({ ...product, text: 'Eins' });
    await studio.useSettings({ cli: 'codex', codexModel: 'other' });
    process.env.FAKE_CODEX_FAIL = '1';
    await studio.sendAndWait({ ...product, text: 'Zwei' });
    await new Promise((resolve) => setTimeout(resolve, 150));

    assert.equal((await studio.stored())[codexKey], THREAD);
    assert.ok(studio.events.some((event) => event.type === 'error'));
  } finally {
    delete process.env.FAKE_CODEX_FAIL;
    await studio.close();
  }
});

test('a start failure keeps the stored Claude session', async () => {
  const studio = await studioWith();
  try {
    await studio.useSettings({ cli: 'claude' });
    await studio.sendAndWait({ ...product, text: 'Eins' });
    const [first] = await studio.turns();
    await studio.useSettings({ cli: 'claude', model: 'haiku' });
    process.env.FAKE_CLAUDE_FAIL = '1';
    await studio.sendAndWait({ ...product, text: 'Zwei' });
    await new Promise((resolve) => setTimeout(resolve, 150));

    assert.deepEqual(await studio.stored(), { [claudeKey()]: first.sessionId });
  } finally {
    delete process.env.FAKE_CLAUDE_FAIL;
    await studio.close();
  }
});

test('Senden stays busy until every queued round has ended', async () => {
  const studio = await studioWith();
  try {
    process.env.FAKE_DELAY = '300';
    await studio.useSettings({ cli: 'claude' });
    await studio.call('chat:send', { ...product, text: 'Eins' });
    await until(async () => (await studio.turns()).length === 1);
    await studio.call('chat:send', { ...product, text: 'Zwei' });
    await until(() => busyOf(studio).includes(false));
    await until(() => studio.events.filter((event) => event.type === 'text').length >= 2, 100);

    assert.deepEqual(busyOf(studio), [true, true, false]);
  } finally {
    delete process.env.FAKE_DELAY;
    await studio.close();
  }
});

test('a fallback still starting when the project switches starts no agent in either project', async () => {
  let picked = null;
  let gate = null;
  const studio = await studioWith({
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [picked] }) },
  });
  try {
    picked = join(studio.dir, 'other');
    await mkdir(join(picked, '.ethlete', 'design'), { recursive: true });
    await writeFile(
      join(studio.dir, 'project', '.ethlete', 'design', 'config.json'),
      JSON.stringify({ products: { frischling: { base: '@ethlete/components' } } }),
    );
    await studio.useSettings({ cli: 'claude' });
    await studio.sendAndWait({ ...product, text: 'Eins' });
    await storeSessionIds(studio.folder, { [codexKey]: '00000000-0000-4000-8000-000000000000' });
    await studio.useSettings({ cli: 'codex' });
    gate = join(studio.folder, 'start', 'questions.settled');
    await new Promise((resolve) => setTimeout(resolve, 200));
    execFileSync('mkfifo', [gate]);
    process.env.FAKE_CODEX_UNKNOWN = '1';
    const sending = studio.call('chat:send', { ...product, text: 'Zwei' });
    await new Promise((resolve) => setTimeout(resolve, 150));
    closeSync(openSync(gate, 'r+'));
    await sending;
    await until(async () => (await studio.turns()).some((turn) => turn.cli === 'codex'));
    await new Promise((resolve) => setTimeout(resolve, 150));
    await studio.call('project:open');
    closeSync(openSync(gate, 'r+'));
    await new Promise((resolve) => setTimeout(resolve, 1000));

    assert.equal((await studio.turns()).filter((turn) => turn.cli === 'codex').length, 1);
    assert.equal((await studio.stored())[codexKey], undefined);
    assert.deepEqual(await storedSessionIdsOf(join(picked, '.ethlete', 'design', 'frischling')), {});
  } finally {
    if (gate) closeSync(openSync(gate, 'r+'));
    delete process.env.FAKE_CODEX_UNKNOWN;
    await studio.close();
  }
});

test('a draft binds with the runner that ran its first turn when the settings change at its end', async () => {
  const studio = await studioWith({ product: false });
  try {
    process.env.FAKE_DELAY = '300';
    await studio.useSettings({ cli: 'codex' });
    await studio.call('chat:send', { key: 'draft-1', productId: null, text: 'Neues Produkt' });
    await until(async () => (await studio.turns()).length === 1);
    await studio.useSettings({ cli: 'claude' });
    await studio.call('chat:send', { key: 'draft-1', productId: null, text: 'Weiter' });

    await until(() => studio.events.some((event) => event.type === 'product'));
    await until(async () => (await studio.stored())[codexKey] === THREAD);
  } finally {
    delete process.env.FAKE_DELAY;
    await studio.close();
  }
});

test('a Codex thread lost after a successful round runs the fallback on a fresh thread', async () => {
  const studio = await studioWith();
  try {
    await studio.useSettings({ cli: 'codex' });
    await studio.sendAndWait({ ...product, text: 'Eins' });
    process.env.FAKE_CODEX_UNKNOWN = '1';
    await studio.sendAndWait({ ...product, text: 'Zwei' });
    const [, failed, fresh, ...more] = await studio.turns();

    assert.equal(failed.resume, THREAD);
    assert.equal(fresh.resume, null);
    assert.match(fresh.text, /\nPerson: Eins\nAgent: .*\n\n---\n\nZwei$/s);
    assert.deepEqual(more, []);
    assert.equal(
      studio.events.some((event) => event.type === 'error'),
      false,
    );
    assert.equal((await studio.stored())[codexKey], THREAD);
  } finally {
    delete process.env.FAKE_CODEX_UNKNOWN;
    await studio.close();
  }
});

test('a fallback reports idle only after the new Codex thread id is on disk', async () => {
  const studio = await studioWith();
  let held = null;
  try {
    await studio.useSettings({ cli: 'codex' });
    await studio.sendAndWait({ ...product, text: 'Eins' });
    process.env.FAKE_CODEX_UNKNOWN = '1';
    const idleBefore = studio.events.filter((event) => event.type === 'busy' && !event.busy).length;
    const projectsBefore = studio.events.filter((event) => event.type === 'project').length;
    held = holdWrites((path, text) => path.includes('agent-sessions.json') && text.includes(THREAD));
    await studio.call('chat:send', { ...product, text: 'Zwei' });
    await held.arrived;
    await until(() => studio.events.filter((event) => event.type === 'project').length > projectsBefore);
    await new Promise((resolve) => setTimeout(resolve, 100));

    assert.equal(studio.events.filter((event) => event.type === 'busy' && !event.busy).length, idleBefore);
    held.release();
    await until(() => studio.events.filter((event) => event.type === 'busy' && !event.busy).length > idleBefore);
    assert.equal((await studio.stored())[codexKey], THREAD);
  } finally {
    held?.release();
    delete process.env.FAKE_CODEX_UNKNOWN;
    await studio.close();
  }
});
