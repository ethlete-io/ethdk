import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { stopApp } from './fixtures/stop-app.mjs';

const GRANDCHILD = `
const { mkdirSync, writeFileSync } = require('node:fs');
process.on('SIGTERM', () => {
  setTimeout(() => {
    mkdirSync(process.argv[1], { recursive: true });
    writeFileSync(process.argv[1] + '/chat.json', '{}');
    process.exit(0);
  }, 400);
});
setInterval(() => undefined, 1000);
`;

const LAUNCHER = `
const { spawn } = require('node:child_process');
spawn(process.execPath, ['-e', ${JSON.stringify(GRANDCHILD)}, process.argv[1]], { stdio: 'inherit' });
process.on('SIGTERM', () => process.exit(0));
setInterval(() => undefined, 1000);
`;

const start = async (dir) => {
  const flushDir = join(dir, 'design');
  await mkdir(flushDir);
  const app = spawn(process.execPath, ['-e', LAUNCHER, flushDir], { detached: true, stdio: 'ignore' });
  await new Promise((resolve) => setTimeout(resolve, 300));

  return { app, flushDir };
};

test('stopApp resolves only after the shutdown write, so the delete finds nothing new', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stop-app-'));
  try {
    const { app, flushDir } = await start(dir);
    await stopApp(app);
    assert.deepEqual(await readdir(flushDir), ['chat.json']);
    await rm(dir, { recursive: true });
    await new Promise((resolve) => setTimeout(resolve, 600));
    assert.deepEqual(await readdir(dirname(dir)).then((names) => names.filter((name) => name === basename(dir))), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('signal then delete at once loses to the shutdown write (the old teardown)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stop-app-'));
  try {
    const { app } = await start(dir);
    process.kill(-app.pid, 'SIGTERM');
    await rm(dir, { recursive: true });
    await new Promise((resolve) => setTimeout(resolve, 800));
    const names = await readdir(dir).catch(() => []);
    assert.deepEqual(names, ['design']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
