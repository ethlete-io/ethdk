import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  agentLaunchOf,
  agentSettingsOf,
  agentSettingsViewOf,
  cliMissingOf,
  notLoggedInOf,
  readAgentSettingsSync,
  writeAgentSettings,
} from './agent-settings.mjs';
import { chatLogPathOf } from './chat-log.mjs';
import { chatParserOf } from './stream-json.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail('timed out');
};

const openStudio = (userData) => {
  const handlers = new Map();
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => userData },
    window: { isDestroyed: () => false, webContents: { on: () => undefined, send: () => undefined } },
  });

  return { call: (name, request) => handlers.get(name)({}, request), stop };
};

const configFixture = async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'studio-v3-agent-config-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const claude = join(home, '.claude');
  const secondClaude = join(home, '.claude-second');
  const codex = join(home, '.codex');
  const writeClaude = async (folder, model, effortLevel) => {
    await mkdir(folder);
    await writeFile(
      join(folder, 'settings.json'),
      JSON.stringify({ model, modelSettings: { [model]: { effortLevel } } }),
    );
  };
  await writeClaude(claude, 'opus', 'xhigh');
  await writeClaude(secondClaude, 'custom-claude', 'max');
  await mkdir(codex);
  await writeFile(
    join(codex, 'config.toml'),
    `model = "configured-codex" # custom provider
model_reasoning_effort = 'high'
[profiles.alternate]
model = "different-model"
model_reasoning_effort = "low"
`,
  );
  await writeFile(
    join(codex, 'models_cache.json'),
    JSON.stringify({
      models: [
        { slug: 'listed-codex', visibility: 'list' },
        { slug: 'hidden-codex', visibility: 'hide' },
        { slug: 'listed-codex' },
      ],
    }),
  );

  return { home, claude, secondClaude, codex };
};

const spawnedWith = async (t, settings) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-agent-settings-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bin = join(dir, 'bin');
  const project = join(dir, 'project');
  const seen = join(dir, 'seen.json');
  await mkdir(bin);
  await mkdir(join(project, '.ethlete', 'design', 'frischling'), { recursive: true });
  await writeFile(join(project, '.ethlete', 'design', 'frischling', 'product.json'), '{ "name": "Frischling" }');
  const executable = join(bin, settings?.cli ?? 'claude');
  await writeFile(
    executable,
    `#!/usr/bin/env node
require('node:fs').writeFileSync(${JSON.stringify(seen)}, JSON.stringify({ argv: process.argv.slice(2), config: process.env.CLAUDE_CONFIG_DIR ?? null }));
setInterval(() => undefined, 1000);
`,
  );
  await chmod(executable, 0o755);
  if (settings) await writeAgentSettings(join(dir, 'studio-v3-agent.json'), settings);
  const previous = { ...process.env };
  delete process.env.CLAUDE_CONFIG_DIR;
  process.env.CODEX_HOME = join(dir, '.codex');
  process.env.PATH = `${bin}:${previous.PATH}`;
  process.env.STUDIO_V3_PROJECT = project;
  const studio = openStudio(dir);
  try {
    await studio.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Hallo' });
    await until(() => readFile(seen, 'utf8').then(Boolean, () => false));

    return JSON.parse(await readFile(seen, 'utf8'));
  } finally {
    await studio.stop();
    process.env = previous;
  }
};

test('the agent starts without CLAUDE_CONFIG_DIR and without overrides by default', async (t) => {
  const seen = await spawnedWith(t, null);

  assert.equal(seen.config, null);
  assert.equal(seen.argv.includes('--model'), false);
  assert.equal(seen.argv.includes('--effort'), false);
});

test('Claude starts with the configured config folder, model and effort', async (t) => {
  const { claude } = await configFixture(t);
  const seen = await spawnedWith(t, { cli: 'claude', model: 'opus', claudeConfigDir: claude, claudeEffort: 'xhigh' });

  assert.equal(seen.config, claude);
  assert.equal(seen.argv[seen.argv.indexOf('--model') + 1], 'opus');
  assert.equal(seen.argv[seen.argv.indexOf('--effort') + 1], 'xhigh');
  assert.ok(seen.argv.includes('--safe-mode'));
  assert.equal(seen.argv[seen.argv.indexOf('--setting-sources') + 1], 'user');
});

test('Codex starts with its model and TOML effort override', async (t) => {
  const seen = await spawnedWith(t, { cli: 'codex', codexModel: 'configured-codex', codexEffort: 'high' });

  assert.equal(seen.argv[0], 'exec');
  assert.equal(seen.argv[seen.argv.indexOf('-m') + 1], 'configured-codex');
  assert.ok(seen.argv.some((arg, index) => arg === '-c' && seen.argv[index + 1] === 'model_reasoning_effort="high"'));
});

test('reads the CLI defaults and options using fixture folders', async (t) => {
  const { home, claude, secondClaude } = await configFixture(t);
  const defaults = agentSettingsViewOf({ cli: 'claude' }, { env: { HOME: home } });

  assert.equal(defaults.claude.configDir, claude);
  assert.equal(defaults.claude.model, 'opus');
  assert.deepEqual(
    defaults.claude.models.find(({ name }) => name === 'opus'),
    { name: 'opus', effort: 'xhigh' },
  );
  assert.equal(defaults.codex.model, 'configured-codex');
  assert.equal(defaults.codex.effort, 'high');
  assert.deepEqual(
    defaults.codex.models.map(({ name }) => name),
    ['listed-codex', 'configured-codex'],
  );

  const inherited = agentSettingsViewOf({ cli: 'claude' }, { env: { HOME: home, CLAUDE_CONFIG_DIR: secondClaude } });
  assert.equal(inherited.claude.configDir, secondClaude);
  assert.equal(inherited.claude.model, 'custom-claude');
  assert.ok(inherited.claude.models.some(({ name, effort }) => name === 'custom-claude' && effort === 'max'));

  const settings = { cli: 'claude', claudeConfigDir: '~/.claude', model: 'local-claude', claudeEffort: 'low' };
  const overridden = agentSettingsViewOf(settings, { env: { HOME: home, CLAUDE_CONFIG_DIR: secondClaude } });
  assert.equal(overridden.claude.configDir, claude);
  assert.equal(overridden.claude.model, 'opus');
  assert.ok(overridden.claude.models.some(({ name }) => name === 'local-claude'));
  assert.deepEqual(overridden.settings, settings);
});

test('missing or malformed config files leave the defaults to the CLI', async (t) => {
  const { home, claude, codex } = await configFixture(t);
  await writeFile(join(claude, 'settings.json'), '{');
  await writeFile(join(codex, 'config.toml'), 'model =');
  await rm(join(codex, 'models_cache.json'));
  const view = agentSettingsViewOf({ cli: 'codex', codexModel: 'saved' }, { env: { HOME: home } });

  assert.equal(view.claude.model, undefined);
  assert.ok(view.claude.models.every(({ effort }) => effort === undefined));
  assert.equal(view.codex.model, undefined);
  assert.equal(view.codex.effort, undefined);
  assert.deepEqual(view.codex.models, [{ name: 'saved' }]);
});

test('the launch keeps an inherited CLAUDE_CONFIG_DIR unless a folder is set', () => {
  const env = { PATH: '/bin', CLAUDE_CONFIG_DIR: '/inherited' };

  assert.equal(agentLaunchOf({ cli: 'claude' }, env).env.CLAUDE_CONFIG_DIR, '/inherited');
  assert.equal(agentLaunchOf({ cli: 'claude', claudeConfigDir: '/set' }, env).env.CLAUDE_CONFIG_DIR, '/set');
});

test('settings validation refuses bad types and normalizes empty fields', () => {
  assert.deepEqual(agentSettingsOf({ cli: 'claude', model: '  ', claudeConfigDir: '' }), { cli: 'claude' });
  assert.deepEqual(agentSettingsOf({ model: ' sonnet ', claudeConfigDir: '~/cfg' }, { home: '/home/x' }), {
    cli: 'claude',
    model: 'sonnet',
    claudeConfigDir: '/home/x/cfg',
  });
  for (const bad of [
    null,
    [],
    'claude',
    { cli: 'gemini' },
    { model: 3 },
    { cli: 'codex', codexModel: '-m' },
    { cli: 'codex', codexEffort: 'invalid' },
    { claudeEffort: 'minimal' },
    { model: '--x' },
  ]) {
    assert.throws(() => agentSettingsOf(bad), undefined, JSON.stringify(bad));
  }
  assert.throws(() => agentSettingsOf({ claudeConfigDir: 'relative/dir' }));
  assert.throws(() => agentSettingsOf({ other: true }));
});

test('only the selected agent fields are validated; the other agent keeps its valid fields', () => {
  assert.deepEqual(agentSettingsOf({ cli: 'codex', claudeConfigDir: 'relative/dir', model: '--x' }), { cli: 'codex' });
  assert.deepEqual(agentSettingsOf({ cli: 'codex', model: 'opus', claudeConfigDir: '/srv/cfg' }), {
    cli: 'codex',
    model: 'opus',
    claudeConfigDir: '/srv/cfg',
  });
  assert.deepEqual(agentSettingsOf({ cli: 'claude', codexModel: '-m' }), { cli: 'claude' });
  assert.throws(() => agentSettingsOf({ cli: 'codex', codexModel: '-m' }));
  assert.throws(() => agentSettingsOf({ cli: 'claude', claudeConfigDir: 'relative/dir' }));
});

test('saving with Codex selected ignores a Claude config path that is a file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-agent-settings-'));
  const file = join(dir, 'not-a-folder');
  await writeFile(file, 'x');
  const target = join(dir, 'studio-v3-agent.json');

  await writeAgentSettings(target, { cli: 'codex', claudeConfigDir: file });
  assert.equal(JSON.parse(await readFile(target, 'utf8')).cli, 'codex');
});

test('the settings file round-trips over IPC and a bad write is refused', async (t) => {
  const { home, claude, secondClaude, codex } = await configFixture(t);
  const previous = { ...process.env };
  process.env.CLAUDE_CONFIG_DIR = claude;
  process.env.CODEX_HOME = codex;
  const studio = openStudio(home);
  try {
    const initial = await studio.call('agent-settings:get');
    assert.deepEqual(initial.settings, { cli: 'claude' });
    assert.equal(initial.claude.model, 'opus');
    const preview = await studio.call('agent-settings:get', secondClaude);
    assert.equal(preview.claude.model, 'custom-claude');
    const settings = { cli: 'claude', model: 'haiku', claudeEffort: 'low' };
    await studio.call('agent-settings:set', settings);
    assert.deepEqual(readAgentSettingsSync(join(home, 'studio-v3-agent.json')), settings);
    await assert.rejects(() => studio.call('agent-settings:set', { model: 7 }));
    assert.deepEqual((await studio.call('agent-settings:get')).settings, settings);
  } finally {
    await studio.stop();
    process.env = previous;
  }
});

test('codex settings keep their own model and pass it as -m, without the Claude folder', () => {
  const settings = agentSettingsOf({ cli: 'codex', model: 'opus', codexModel: ' gpt-x ', claudeConfigDir: '/cfg' });
  const env = { PATH: '/bin' };

  assert.deepEqual(settings, { cli: 'codex', model: 'opus', codexModel: 'gpt-x', claudeConfigDir: '/cfg' });
  assert.deepEqual(agentLaunchOf(settings, env), { args: ['-m', 'gpt-x'], env });
  assert.deepEqual(agentLaunchOf({ cli: 'codex' }, env).args, []);
});

test('the login hint names the CLI and the config folder Studio uses', () => {
  assert.match(notLoggedInOf({ cli: 'claude' }), /Claude Code ist nicht angemeldet.*`claude`.*\/login/);
  assert.match(
    notLoggedInOf({ cli: 'claude', claudeConfigDir: '/srv/claude-cfg' }),
    /`CLAUDE_CONFIG_DIR=\/srv\/claude-cfg claude`.*\/login/,
  );
  assert.match(
    notLoggedInOf({ cli: 'claude', claudeConfigDir: "/a b/it's" }),
    /`CLAUDE_CONFIG_DIR='\/a b\/it'\\''s' claude`/,
  );
  assert.match(notLoggedInOf({ cli: 'codex' }), /Codex ist nicht angemeldet.*`codex login`/);
  assert.match(cliMissingOf({ cli: 'codex' }), /`codex` wurde nicht gefunden/);
  assert.match(cliMissingOf({ cli: 'claude' }), /`claude` wurde nicht gefunden/);
});

test('a Claude login failure under a config folder names that folder', () => {
  const parse = chatParserOf({ notLoggedIn: notLoggedInOf({ cli: 'claude', claudeConfigDir: '/srv/claude-cfg' }) });
  parse(JSON.stringify({ type: 'assistant', error: 'authentication_failed', message: { id: 'm1', content: [] } }));
  const [end] = parse(JSON.stringify({ type: 'result', is_error: true, result: 'Invalid API key' }));

  assert.match(end.error, /CLAUDE_CONFIG_DIR=\/srv\/claude-cfg claude/);
});

test('a saved setting applies to the next send in the same step, after the running turn', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-agent-settings-next-'));
  const bin = join(dir, 'bin');
  const project = join(dir, 'project');
  const seen = join(dir, 'seen.jsonl');
  const bothSent = join(dir, 'both-sent');
  const chatLog = chatLogPathOf(join(project, '.ethlete', 'design', 'frischling'));
  await mkdir(bin);
  await mkdir(join(project, '.ethlete', 'design', 'frischling'), { recursive: true });
  await writeFile(join(project, '.ethlete', 'design', 'frischling', 'product.json'), '{ "name": "Frischling" }');
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
if (process.argv[2] === 'auth') {
  console.log('{ "loggedIn": true }');
  process.exit();
}
const fs = require('node:fs');
fs.appendFileSync(${JSON.stringify(seen)}, JSON.stringify({ argv: process.argv.slice(2), pid: process.pid }) + '\\n');
let rest = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  rest += chunk;
  const lines = rest.split('\\n');
  rest = lines.pop();
  for (const line of lines.filter(Boolean)) {
    const held = setInterval(() => {
      if (!fs.existsSync(${JSON.stringify(bothSent)})) return;
      clearInterval(held);
      process.stdout.write(JSON.stringify({ type: 'result', is_error: false, result: 'ok' }) + '\\n');
    }, 10);
  }
});
setInterval(() => undefined, 1000);
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  delete process.env.CLAUDE_CONFIG_DIR;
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
  const call = (name, request) => handlers.get(name)({}, request);
  const runs = () => readFile(seen, 'utf8').then(completeJsonlLines, () => []);
  const ended = () => events.filter((event) => event.type === 'busy' && !event.busy).length;
  try {
    await call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Eins' });
    await call('agent-settings:set', { cli: 'claude', model: 'haiku' });
    const secondSend = call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Zwei' });
    await until(async () => (await readFile(chatLog, 'utf8')).includes('Zwei'));
    await writeFile(bothSent, '');
    await secondSend;
    await until(async () => (await runs()).length === 2);
    await until(() => ended());
    const [first, second] = await runs();

    assert.equal(first.argv.includes('--model'), false);
    assert.equal(second.argv[second.argv.indexOf('--model') + 1], 'haiku');
    assert.equal(second.argv[second.argv.indexOf('--resume') + 1], first.argv[first.argv.indexOf('--session-id') + 1]);
    assert.deepEqual(
      events.filter(({ type }) => type === 'busy').map(({ busy }) => busy),
      [true, true, false],
    );
  } finally {
    await stop();
    process.env = previous;
  }
});

test('saving refuses a configuration path that is a file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-agent-settings-'));
  const file = join(dir, 'not-a-folder');
  await writeFile(file, 'x');
  const target = join(dir, 'studio-v3-agent.json');

  await assert.rejects(writeAgentSettings(target, { cli: 'claude', claudeConfigDir: file }), /Ordner/);
  await assert.rejects(readFile(target, 'utf8'), { code: 'ENOENT' });
});

test('two quick saves each write their own temp file and the last one wins', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-agent-settings-'));
  const target = join(dir, 'studio-v3-agent.json');

  await Promise.all([
    writeAgentSettings(target, { cli: 'claude', model: 'one' }),
    writeAgentSettings(target, { cli: 'claude', model: 'two' }),
    writeAgentSettings(target, { cli: 'claude', model: 'three' }),
  ]);

  assert.equal(JSON.parse(await readFile(target, 'utf8')).model, 'three');
});
