import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { agentOutputOf } from './agent-output.mjs';

const block = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const echoOf = (t) => {
  const child = spawn('cat', { stdio: ['pipe', 'pipe', 'ignore'] });
  const output = agentOutputOf(child.stdout.setEncoding('utf8'));
  output.follow();
  t.after(() => {
    output.unfollow();
    child.kill();
  });

  return { child, output };
};
const passed = async (output, time) => {
  while (output.emptyAt() <= time) await delay(10);
};

test('an output without news counts as read up to now, one that came in while Studio was busy only up to then', async (t) => {
  const { child, output } = echoOf(t);
  await passed(output, Date.now());
  const read = once(child.stdout, 'data');
  child.stdin.write('line\n');
  const busySince = Date.now();
  block(400);
  await read;
  assert.ok(output.emptyAt() <= busySince);
  await passed(output, busySince + 400);
});

test('a line that is not whole yet leaves the time where it was', async (t) => {
  const { child, output } = echoOf(t);
  const read = once(child.stdout, 'data');
  child.stdin.write('ha');
  await read;
  const time = output.emptyAt();
  await delay(200);
  assert.equal(output.emptyAt(), time);
  child.stdin.write('lf\n');
  await passed(output, time);
});

test('what an agent sent before it ended is read once the output is drained', async (t) => {
  const { child, output } = echoOf(t);
  let text = '';
  child.stdout.on('data', (chunk) => (text += chunk));
  child.stdin.end('line\n'.repeat(100_000));
  await once(child, 'exit');
  await output.drained();
  assert.equal(text.length, 500_000);
});
