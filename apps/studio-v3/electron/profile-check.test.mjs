import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { INITIAL, reduce } from '../src/app/chat-reduce.ts';
import { writeAgentSettings } from './agent-settings.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const FAKE = (dir, cli) => `#!/usr/bin/env node
const fs = require('node:fs');
const argv = process.argv.slice(2);
const isIn = fs.existsSync(${JSON.stringify(join(dir, 'signed-in-'))} + ${
  cli === 'claude' ? `require('node:path').basename(process.env.CLAUDE_CONFIG_DIR ?? 'none')` : `'codex'`
});
const log = (entry) => fs.appendFileSync(${JSON.stringify(join(dir, 'log.jsonl'))}, JSON.stringify({ cli: '${cli}', pid: process.pid, isIn, ...entry }) + '\\n');
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
if (argv[1] === 'status') {
  log({ status: true });
  if ('${cli}' === 'claude') line({ loggedIn: isIn });
  else process.stderr.write(isIn ? 'Logged in using ChatGPT\\n' : 'Not logged in\\n');
  process.exit(isIn ? 0 : 1);
}
const delay = Number(process.env.FAKE_DELAY ?? 0);
if ('${cli}' === 'codex') {
  let text = '';
  process.stdin.on('data', (chunk) => (text += chunk)).on('end', () => {
    log({ text });
    if (!isIn) {
      process.stderr.write('Error: Not logged in. Run \`codex login\` or set CODEX_API_KEY.\\n');
      process.exit(1);
    }
    line({ type: 'thread.started', thread_id: '019a0000-0000-7000-8000-000000000001' });
    line({ type: 'turn.started' });
    line({ type: 'item.completed', item: { id: 'item_1', type: 'agent_message', text: 'Fertig.' } });
    setTimeout(() => line({ type: 'turn.completed' }), delay);
  });
} else {
  let rest = '';
  let n = 0;
  process.stdin.setEncoding('utf8').on('data', (chunk) => {
    const lines = (rest + chunk).split('\\n');
    rest = lines.pop();
    for (const sent of lines.filter(Boolean)) {
      log({ text: JSON.parse(sent).message.content });
      const id = process.pid + '-' + ++n;
      if (isIn) {
        line({ type: 'assistant', message: { id, content: [{ type: 'text', text: 'Fertig.' }] } });
        setTimeout(() => line({ type: 'result', is_error: false, result: 'ok' }), delay);
      } else {
        line({ type: 'assistant', error: 'authentication_failed', message: { id, content: [{ type: 'text', text: 'Please run /login' }] } });
        line({ type: 'result', is_error: true, result: 'Please run /login' });
      }
    }
  });
  setInterval(() => undefined, 1000);
}
`;

const until = async (check, what) => {
  for (let tries = 0; tries < 400; tries++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail(`timed out: ${what}`);
};
const isAlive = (pid) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

const studioWith = async (t, settingsOf, { signedIn = [], delay = 0 } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-profile-'));
  const folder = join(dir, 'project', '.ethlete', 'design', 'werkstatt');
  await mkdir(join(dir, 'bin'));
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'product.json'), '{ "name": "Werkstatt" }');
  for (const cli of ['claude', 'codex']) {
    await writeFile(join(dir, 'bin', cli), FAKE(dir, cli));
    await chmod(join(dir, 'bin', cli), 0o755);
  }
  const signIn = (name) => writeFile(join(dir, `signed-in-${name}`), '');
  for (const name of signedIn) await signIn(name);
  await writeAgentSettings(join(dir, 'studio-v3-agent.json'), settingsOf(dir));
  const previous = { ...process.env };
  delete process.env.CLAUDE_CONFIG_DIR;
  Object.assign(process.env, {
    PATH: `${join(dir, 'bin')}:${previous.PATH}`,
    STUDIO_V3_PROJECT: join(dir, 'project'),
    FAKE_DELAY: String(delay),
  });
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
  t.after(async () => {
    await stop();
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });
  const log = async () =>
    (await readFile(join(dir, 'log.jsonl'), 'utf8').catch(() => ''))
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));

  return {
    dir,
    events,
    signIn,
    call: (name, ...args) => handlers.get(name)({}, ...args),
    turns: async () => (await log()).filter(({ status }) => !status),
    checks: async () => (await log()).filter(({ status }) => status),
    idles: () => events.filter(({ type, busy }) => type === 'busy' && !busy).length,
    errorsIn: (key) =>
      events
        .filter((event) => event.key === key)
        .reduce(reduce, reduce(INITIAL, { key, type: 'open', productId: null, step: 'fragen' }))
        .chats[key].items.filter(({ kind }) => kind === 'error')
        .map(({ text }) => text),
  };
};

const KEY = 'werkstatt';
const message = (text) => ({ key: KEY, productId: KEY, text });
const claude = (name) => (dir) => ({ cli: 'claude', claudeConfigDir: join(dir, name) });
const codex = () => ({ cli: 'codex' });

for (const [name, from, to, profile] of [
  ['Claude', claude('alt'), claude('neu'), 'neu'],
  ['Codex', codex, () => ({ cli: 'codex', codexModel: 'anderes' }), 'codex'],
]) {
  test(`${name}, signed in after the save: the error goes and the failed message is sent again once`, async (t) => {
    const studio = await studioWith(t, from);
    await studio.call('chat:send', message('Mach das Tor breiter'));
    await until(() => studio.idles() === 1, 'the failed turn');
    assert.match(studio.errorsIn(KEY).join(), /nicht angemeldet/);
    const [failed] = await studio.turns();

    await studio.signIn(profile);
    await studio.call('agent-settings:set', to(studio.dir), KEY);
    await until(() => studio.idles() === 2, 'the message sent again');

    const turns = await studio.turns();
    assert.equal(turns.length, 2);
    assert.equal(turns[1].isIn, true);
    assert.equal(turns[1].text.split('Mach das Tor breiter').length, 2);
    assert.deepEqual(studio.errorsIn(KEY), []);
    await until(() => !isAlive(failed.pid), 'the end of the old agent');
  });

  test(`${name}, signed in after the save: the silent first turn of an empty chat runs again`, async (t) => {
    const studio = await studioWith(t, from);
    await studio.call('chat:start', { key: 'neu-1' });
    await until(() => studio.idles() === 1, 'the failed start');

    await studio.signIn(profile);
    await studio.call('agent-settings:set', to(studio.dir), 'neu-1');
    await until(() => studio.idles() === 2, 'the start sent again');

    assert.equal((await studio.turns()).length, 2);
    assert.deepEqual(studio.errorsIn('neu-1'), []);
  });

  test(`${name}, not signed in after the save: only the new error stands, nothing is sent`, async (t) => {
    const studio = await studioWith(t, from);
    await studio.call('chat:send', message('Hallo'));
    await until(() => studio.idles() === 1, 'the failed turn');

    await studio.call('agent-settings:set', to(studio.dir), KEY);
    await until(() => studio.events.some(({ type }) => type === 'login'), 'the new error');

    const errors = studio.errorsIn(KEY);
    assert.equal(errors.length, 1);
    assert.match(errors[0], name === 'Claude' ? /CLAUDE_CONFIG_DIR=\S+\/neu claude/ : /`codex login`/);
    assert.equal((await studio.turns()).length, 1);
  });
}

test('a save ends the idle agent of the old profile and leaves a running turn alone', async (t) => {
  const studio = await studioWith(t, claude('alt'), { signedIn: ['alt', 'neu'], delay: 1500 });
  await studio.call('chat:send', message('Eins'));
  await until(async () => (await studio.turns()).length === 1, 'the running turn');
  const [{ pid }] = await studio.turns();

  await studio.call('agent-settings:set', claude('neu')(studio.dir), KEY);
  await until(async () => (await studio.checks()).length === 1, 'the check');
  assert.ok(isAlive(pid));
  await until(() => studio.idles() === 1, 'the end of the turn');
  assert.deepEqual(studio.errorsIn(KEY), []);
  assert.ok(isAlive(pid));

  await studio.call('agent-settings:set', { ...claude('neu')(studio.dir), model: 'haiku' }, KEY);
  await until(() => !isAlive(pid), 'the end of the idle agent');
  assert.equal((await studio.turns()).length, 1);
});

test('a save without a change checks nothing', async (t) => {
  const studio = await studioWith(t, claude('alt'));
  await studio.call('agent-settings:set', claude('alt')(studio.dir), KEY);
  await new Promise((resolve) => setTimeout(resolve, 500));

  assert.deepEqual(await studio.checks(), []);
  assert.deepEqual(studio.errorsIn(KEY), []);
});
