import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { resumeKeyOf, storeSessionIds } from './agent-session.mjs';
import { writeAgentSettings } from './agent-settings.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const FAKE_CLAUDE = (log) => `#!/bin/sh
for arg in "$@"; do
  if [ "$arg" = --resume ]; then
    echo resume >> '${log}'
    echo 'No conversation found with session ID: gone' >&2
    exit 1
  fi
done
read -r line
echo fresh >> '${log}'
echo '{"type":"assistant","message":{"id":"msg_1","role":"assistant","content":[{"type":"text","text":"Claude antwortet."}]}}'
echo '{"type":"result","is_error":false,"result":"ok"}'
read -r line
`;

const slowReadsOf = (t, name) => {
  const read = fs.promises.readFile;
  t.mock.method(fs.promises, 'readFile', async (path, ...rest) => {
    if (String(path).endsWith(name)) await delay(300);

    return read(path, ...rest);
  });
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
};

test('a resumed agent that ends before its chat is ready still gets its fresh start', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-resume-slow-'));
  const folder = join(dir, 'project', '.ethlete', 'design', 'laden');
  const log = join(dir, 'starts');
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'product.json'), '{ "name": "Laden" }');
  await writeFile(join(bin, 'claude'), FAKE_CLAUDE(log));
  await chmod(join(bin, 'claude'), 0o755);
  await writeAgentSettings(join(dir, 'studio-v3-agent.json'), { cli: 'claude' });
  const previous = { ...process.env };
  delete process.env.CLAUDE_CONFIG_DIR;
  Object.assign(process.env, { PATH: `${bin}:${previous.PATH}`, STUDIO_V3_PROJECT: join(dir, 'project') });
  await storeSessionIds(folder, { [resumeKeyOf({ step: 'fragen', settings: { cli: 'claude' }, env: {} })]: 'gone' });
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
  slowReadsOf(t, 'agent-sessions.json');

  await handlers.get('chat:send')({}, { key: 'chat', productId: 'laden', text: 'Eins' });
  for (let tries = 0; tries < 400 && !events.some(({ type, busy }) => type === 'busy' && !busy); tries++)
    await delay(25);

  assert.equal(events.findLast(({ type }) => type === 'busy')?.busy, false, 'the chat is free again');
  assert.deepEqual(
    events.filter(({ type }) => type === 'error'),
    [],
  );
  assert.deepEqual((await readFile(log, 'utf8')).trim().split('\n'), ['resume', 'fresh']);
});
