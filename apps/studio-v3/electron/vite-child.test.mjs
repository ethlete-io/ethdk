import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { freePort } from './fixtures/free-port.mjs';

const viteChild = fileURLToPath(new URL('./vite-child.mjs', import.meta.url));

test('the Vite child serves its own app config from any working directory', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'studio-vite-child-'));
  const port = await freePort();
  const child = spawn('node', [viteChild], {
    cwd,
    env: { ...process.env, STUDIO_V3_PORT: String(port), STUDIO_V3_PROJECT: '', FORCE_COLOR: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let output = '';
  const exited = new Promise((resolve) => child.once('exit', resolve));
  try {
    const listening = await new Promise((resolve) => {
      const onData = (chunk) => {
        output += chunk;
        if (stripVTControlCharacters(output).includes(`127.0.0.1:${port}`)) resolve(true);
      };
      child.stdout.on('data', onData);
      child.stderr.on('data', onData);
      void exited.then(() => resolve(false));
    });
    assert.ok(listening, output);
    const response = await fetch(`http://127.0.0.1:${port}/canvas.html`);
    assert.equal(response.status, 200);
  } finally {
    child.stdin.end();
    await exited;
    await rm(cwd, { recursive: true, force: true });
  }
});

test('with port 0 the Vite client connects its HMR socket to the port the server bound', async () => {
  const child = spawn('node', [viteChild], {
    env: { ...process.env, STUDIO_V3_PORT: '0', STUDIO_V3_PROJECT: '' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let output = '';
  const exited = new Promise((resolve) => child.once('exit', resolve));
  try {
    const port = await new Promise((resolve) => {
      const onData = (chunk) => {
        output += chunk;
        const bound = /Local:\s+http:\/\/127\.0\.0\.1:(\d+)\//u.exec(stripVTControlCharacters(output));
        if (bound) resolve(Number(bound[1]));
      };
      child.stdout.on('data', onData);
      child.stderr.on('data', onData);
      void exited.then(() => resolve(0));
    });
    assert.ok(port > 0, output);
    const client = await (await fetch(`http://127.0.0.1:${port}/@vite/client`)).text();
    assert.match(client, new RegExp(`const hmrPort = ${port};`, 'u'));
    assert.match(client, new RegExp(`const directSocketHost = "127\\.0\\.0\\.1:${port}/";`, 'u'));
  } finally {
    child.stdin.end();
    await exited;
  }
});
