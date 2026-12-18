import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { agentLaunchOf, agentSettingsOf, readAgentSettingsSync, writeAgentSettings } from './agent-settings.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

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

const spawnedWith = async (settings) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-agent-settings-'));
  const bin = join(dir, 'bin');
  const project = join(dir, 'project');
  const seen = join(dir, 'seen.json');
  await mkdir(bin);
  await mkdir(join(project, '.ethlete', 'design', 'frischling'), { recursive: true });
  await writeFile(join(project, '.ethlete', 'design', 'frischling', 'product.json'), '{ "name": "Frischling" }');
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
require('node:fs').writeFileSync(${JSON.stringify(seen)}, JSON.stringify({ argv: process.argv.slice(2), config: process.env.CLAUDE_CONFIG_DIR ?? null }));
setInterval(() => undefined, 1000);
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  if (settings) await writeAgentSettings(join(dir, 'studio-v3-agent.json'), settings);
  const previous = { ...process.env };
  delete process.env.CLAUDE_CONFIG_DIR;
  process.env.PATH = `${bin}:${previous.PATH}`;
  process.env.STUDIO_V3_PROJECT = project;
  const studio = openStudio(dir);
  try {
    await studio.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Hallo' });
    await until(() => readFile(seen, 'utf8').then(Boolean, () => false));

    return JSON.parse(await readFile(seen, 'utf8'));
  } finally {
    studio.stop();
    process.env = previous;
  }
};

test('the agent starts without CLAUDE_CONFIG_DIR and without --model by default', async () => {
  const seen = await spawnedWith(null);

  assert.equal(seen.config, null);
  assert.equal(seen.argv.includes('--model'), false);
});

test('the agent starts with the configured config folder and model', async () => {
  const seen = await spawnedWith({ cli: 'claude', model: 'opus', claudeConfigDir: '/srv/claude-cfg' });

  assert.equal(seen.config, '/srv/claude-cfg');
  assert.equal(seen.argv[seen.argv.indexOf('--model') + 1], 'opus');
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
  for (const bad of [null, [], 'claude', { cli: 'codex' }, { model: 3 }, { claudeConfigDir: 5 }, { model: '--x' }]) {
    assert.throws(() => agentSettingsOf(bad), undefined, JSON.stringify(bad));
  }
  assert.throws(() => agentSettingsOf({ claudeConfigDir: 'relative/dir' }));
  assert.throws(() => agentSettingsOf({ other: true }));
});

test('the settings file round-trips over IPC and a bad write is refused', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-agent-settings-ipc-'));
  const studio = openStudio(dir);
  try {
    assert.deepEqual(await studio.call('agent-settings:get'), { cli: 'claude' });
    await studio.call('agent-settings:set', { cli: 'claude', model: 'haiku' });
    assert.deepEqual(readAgentSettingsSync(join(dir, 'studio-v3-agent.json')), { cli: 'claude', model: 'haiku' });
    assert.deepEqual(await studio.call('agent-settings:get'), { cli: 'claude', model: 'haiku' });
    await assert.rejects(() => studio.call('agent-settings:set', { model: 7 }));
    assert.deepEqual(await studio.call('agent-settings:get'), { cli: 'claude', model: 'haiku' });
  } finally {
    studio.stop();
  }
});
