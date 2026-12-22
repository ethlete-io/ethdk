import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { openInEditor } from './editor-launch.mjs';

const spawnOf = (outcomes) => {
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push({ command, args, options });
    const child = new EventEmitter();
    child.unref = () => undefined;
    queueMicrotask(() => {
      const outcome = outcomes[command] ?? 'missing';
      if (outcome === 'missing') child.emit('error', Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }));
      else {
        child.emit('spawn');
        child.emit('exit', outcome === 'fails' ? 1 : 0);
      }
    });

    return child;
  };

  return { calls, spawn };
};

const FOLDER = '/home/a b/$(x) & "projekt"';

test('starts code detached with the folder as one argument, without a shell', async () => {
  const { calls, spawn } = spawnOf({ code: 'runs' });
  await openInEditor(FOLDER, { spawn, platform: 'linux' });
  assert.deepEqual(calls, [{ command: 'code', args: [FOLDER], options: { detached: true, stdio: 'ignore' } }]);
});

test('rejects with the path when code is not found', async () => {
  const { spawn } = spawnOf({});
  await assert.rejects(openInEditor(FOLDER, { spawn, platform: 'linux' }), {
    message: `VS Code wurde nicht gefunden. Installiere den Befehl „code“ oder öffne den Ordner selbst: ${FOLDER}`,
  });
});

test('macOS without code on the PATH opens the app, and rejects when the app is missing too', async () => {
  const found = spawnOf({ open: 'runs' });
  await openInEditor(FOLDER, { spawn: found.spawn, platform: 'darwin' });
  assert.deepEqual(found.calls.at(-1).args, ['-a', 'Visual Studio Code', FOLDER]);

  const absent = spawnOf({ open: 'fails' });
  await assert.rejects(openInEditor(FOLDER, { spawn: absent.spawn, platform: 'darwin' }), /nicht gefunden/u);
});

test('Windows starts Code.exe next to code.cmd instead of the script', async () => {
  const exe = 'C:\\Tools & Co\\VS Code\\Code.exe';
  const files = new Set(['C:\\Tools & Co\\VS Code\\bin\\code.cmd', exe]);
  const { calls, spawn } = spawnOf({ [exe]: 'runs' });
  await openInEditor('C:\\a & b', {
    spawn,
    platform: 'win32',
    env: { Path: 'C:\\Windows;"C:\\Tools & Co\\VS Code\\bin"' },
    exists: (file) => files.has(file),
  });
  assert.deepEqual(
    calls.map(({ command, args }) => [command, args]),
    [[exe, ['C:\\a & b']]],
  );
});

test('Windows without VS Code rejects and starts nothing', async () => {
  const { calls, spawn } = spawnOf({});
  await assert.rejects(
    openInEditor('C:\\a', { spawn, platform: 'win32', env: {}, exists: () => false }),
    /nicht gefunden/u,
  );
  assert.deepEqual(calls, []);
});
