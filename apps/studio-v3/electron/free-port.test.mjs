import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from './fixtures/free-port.mjs';

const fixture = fileURLToPath(new URL('./fixtures/free-port.mjs', import.meta.url));

const portsOfAnotherProcess = async (t, count) => {
  const script = `import { freePort } from ${JSON.stringify(fixture)};
    const ports = [];
    for (let i = 0; i < ${count}; i++) ports.push(await freePort());
    console.log(JSON.stringify(ports));
    setInterval(() => undefined, 1000);`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => child.kill());
  let output = '';
  for await (const chunk of child.stdout) {
    output += chunk;
    if (output.endsWith('\n')) break;
  }

  return JSON.parse(output);
};

test('processes that run at the same time never get the same port, also while nothing listens on it yet', async (t) => {
  const ports = (await Promise.all([1, 2, 3].map(() => portsOfAnotherProcess(t, 400)))).flat();
  assert.equal(new Set(ports).size, ports.length);
});

test('a port another program listens on is left out', async (t) => {
  const taken = await freePort();
  const program = createServer().listen(taken);
  t.after(() => program.close());
  await new Promise((resolve) => program.once('listening', resolve));
  const ports = await Promise.all(Array.from({ length: 200 }, freePort));
  assert.ok(!ports.includes(taken));
});

test(
  'the system never gives a free port to an outgoing connection or to a server on port 0',
  { skip: process.platform !== 'linux' },
  async () => {
    const [first] = (await readFile('/proc/sys/net/ipv4/ip_local_port_range', 'utf8')).split(/\s+/u).map(Number);
    const ports = await Promise.all(Array.from({ length: 200 }, freePort));
    assert.ok(Math.max(...ports) < first);
  },
);
