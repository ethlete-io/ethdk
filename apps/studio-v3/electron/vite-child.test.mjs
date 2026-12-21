import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from './fixtures/free-port.mjs';

const viteChild = fileURLToPath(new URL('./vite-child.mjs', import.meta.url));

test('the Vite child serves its own app config from any working directory', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'studio-vite-child-'));
  const port = await freePort();
  const child = spawn('node', [viteChild], {
    cwd,
    env: { ...process.env, STUDIO_V3_PORT: String(port), STUDIO_V3_PROJECT: '' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let output = '';
  const exited = new Promise((resolve) => child.once('exit', resolve));
  try {
    const listening = await new Promise((resolve) => {
      const onData = (chunk) => {
        output += chunk;
        if (output.includes(`127.0.0.1:${port}`)) resolve(true);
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
