import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { agentOf } from './agent-process.mjs';

const CLIS = ['claude', 'codex'];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TEXT_LINE = {
  claude: { type: 'assistant', message: { id: 'm', content: [{ type: 'text', text: 'Hallo' }] } },
  codex: { type: 'item.completed', item: { id: 'i', type: 'agent_message', text: 'Hallo' } },
};
const END_LINE = { claude: { type: 'result', is_error: false, result: '' }, codex: { type: 'turn.completed' } };

// macOS now and then holds the first start of a new script for 30 seconds.
const START_LIMIT_MS = 45_000;

const until = async (done) => {
  const end = Date.now() + START_LIMIT_MS;
  while (!done()) {
    assert.ok(Date.now() < end, 'timed out');
    await wait(10);
  }
};

/** A script that writes `file` again and again until it ends. */
const writerOf = (file) => `setInterval(() => require('node:fs').appendFileSync(${JSON.stringify(file)}, 'x'), 5);`;

/** An agent of `cli` whose CLI is the script `source`, with a first message sent. */
const agentIn = async (t, cli, sourceOf, { isSent = true, onEvent = () => undefined } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-process-end-'));
  const file = join(dir, 'written');
  const source = sourceOf?.({ dir, file });
  if (source) await writeFile(join(dir, cli), `#!${process.execPath}\n${source}`, { mode: 0o755 });
  const path = process.env.PATH;
  process.env.PATH = [dir, path].join(delimiter);
  const events = [];
  let agent;
  try {
    agent = agentOf({
      cwd: dir,
      settings: { cli },
      sessionId: 's',
      resume: false,
      instructions: 'x',
      onEvent: (event) => {
        events.push(event);
        onEvent(event, agent);
      },
    });
    if (isSent) agent.send('Los');
  } finally {
    process.env.PATH = path;
  }
  t.after(async () => {
    await agent.stop();
    const pid = await readFile(join(dir, 'pid'), 'utf8').catch(() => null);
    try {
      if (pid) process.kill(Number(pid), 'SIGKILL');
    } catch {
      // It has ended already.
    }
    await rm(dir, { recursive: true, force: true });
  });

  return { agent, dir, events, file };
};

const assertNoWriteAfter = async (file) => {
  const { size } = await stat(file);
  await wait(400);
  assert.equal((await stat(file)).size, size, 'a write landed after the end');
};

for (const cli of CLIS) {
  test(`${cli}: no write lands after the end of a process that takes its time`, async (t) => {
    const { agent, file } = await agentIn(
      t,
      cli,
      ({ file }) => `process.on('SIGTERM', () => setTimeout(() => process.exit(0), 300)); ${writerOf(file)}`,
    );
    await until(() => existsSync(file));
    const ended = await agent.stop();
    await assertNoWriteAfter(file);
    assert.equal(ended, true);
  });

  test(`${cli}: a process that ignores the end is forced`, async (t) => {
    const { agent, file } = await agentIn(
      t,
      cli,
      ({ file }) => `process.on('SIGTERM', () => undefined); ${writerOf(file)}`,
    );
    await until(() => existsSync(file));
    const ended = await agent.stop();
    await assertNoWriteAfter(file);
    assert.equal(ended, true);
  });

  for (const [where, detached] of [
    ['its group', false],
    ['a session of its own', true],
  ]) {
    test(`${cli}: a command in ${where} that ignores the end goes with its agent`, async (t) => {
      const { agent, file } = await agentIn(t, cli, ({ dir, file }) => {
        const command = `process.on('SIGTERM', () => undefined); ${writerOf(file)}`;

        return `const child = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(command)}], { detached: ${detached}, stdio: 'ignore' });
require('node:fs').writeFileSync(${JSON.stringify(join(dir, 'pid'))}, String(child.pid));
setInterval(() => undefined, 1000);`;
      });
      await until(() => existsSync(file));
      const ended = await agent.stop();
      await assertNoWriteAfter(file);
      assert.equal(ended, true);
    });
  }

  test(`${cli}: what a process left behind at its own end goes too`, async (t) => {
    const { agent, dir, events, file } = await agentIn(t, cli, ({ dir, file }) => {
      const command = `process.on('SIGTERM', () => undefined); ${writerOf(file)}`;

      return `const fs = require('node:fs');
const child = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(command)}], { stdio: 'ignore' });
fs.writeFileSync(${JSON.stringify(join(dir, 'pid'))}, String(child.pid));
setInterval(() => fs.existsSync(${JSON.stringify(file)}) && process.exit(3), 10);`;
    });
    await until(() => events.some(({ type }) => type === 'exit'));
    assert.ok(existsSync(join(dir, 'pid')));
    const ended = await agent.stop();
    await assertNoWriteAfter(file);
    assert.equal(ended, true);
  });

  for (const [when, isStopped] of [
    ['is killed', false],
    ['ends right after the stop', true],
  ]) {
    test(`${cli}: an agent and its command in a session of its own go with a Studio that ${when}`, async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-process-end-'));
      const pidFiles = ['agent', 'command'].map((role) => join(dir, `${role}.pid`));
      const deafOf = (file) =>
        `process.on('SIGTERM', () => undefined); setInterval(() => undefined, 1000); require('node:fs').writeFileSync(${JSON.stringify(file)}, String(process.pid));`;
      await writeFile(
        join(dir, cli),
        `#!${process.execPath}\n${deafOf(pidFiles[0])}
require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(deafOf(pidFiles[1]))}], { detached: true, stdio: 'ignore' });`,
        { mode: 0o755 },
      );
      const studio = spawn(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `const { agentOf } = await import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, 'agent-process.mjs')).href)});
const agent = agentOf({ cwd: ${JSON.stringify(dir)}, settings: { cli: '${cli}' }, sessionId: 's', resume: false, instructions: 'x', onEvent: () => undefined });
agent.send('Los');
process.on('SIGTERM', () => { void agent.stop(); process.exit(0); });
setInterval(() => undefined, 1000);`,
        ],
        { env: { ...process.env, PATH: [dir, process.env.PATH].join(delimiter) }, stdio: 'ignore' },
      );
      const isRunning = (pid) => {
        try {
          return process.kill(pid, 0);
        } catch {
          return false;
        }
      };
      const pids = [];
      t.after(async () => {
        studio.kill('SIGKILL');
        for (const pid of pids.filter(isRunning)) process.kill(pid, 'SIGKILL');
        await rm(dir, { recursive: true, force: true });
      });
      for (const file of pidFiles) {
        let pid = 0;
        await until(() => (pid = existsSync(file) && Number(readFileSync(file, 'utf8'))));
        pids.push(pid);
      }
      studio.kill(isStopped ? 'SIGTERM' : 'SIGKILL');
      await until(() => !pids.some(isRunning));
    });
  }

  test(`${cli}: the end resolves for a process stopped twice and one that has ended`, async (t) => {
    const { agent, events } = await agentIn(t, cli, () => 'process.stdin.once("data", () => process.exit(3));');
    await until(() => events.some(({ type }) => type === 'exit'));
    assert.deepEqual(await Promise.all([agent.stop(), agent.stop()]), [true, true]);
    assert.equal(await agent.stop(), true);
    assert.equal(events.length, 1);
  });

  test(`${cli}: the end of a CLI that is missing brings no error to the chat`, async (t) => {
    const { agent, events } = await agentIn(t, cli, null);
    assert.equal(await agent.stop(), true);
    await wait(50);
    assert.deepEqual(events, []);
  });

  test(`${cli}: a line the process still prints at its end is no event`, async (t) => {
    const line = `process.stdout.write(${JSON.stringify(`${JSON.stringify(TEXT_LINE[cli])}\n`)});`;
    const { agent, events, file } = await agentIn(
      t,
      cli,
      ({ file }) =>
        `process.on('SIGTERM', () => { ${line} setTimeout(() => process.exit(1), 50); }); ${writerOf(file)}`,
    );
    await until(() => existsSync(file));
    await agent.stop();
    await wait(50);
    assert.deepEqual(events, []);
  });

  test(`${cli}: the lines behind the one that ends the agent are no events`, async (t) => {
    const lines = [TEXT_LINE[cli], END_LINE[cli]].map((line) => `${JSON.stringify(line)}\n`).join('');
    const { events } = await agentIn(
      t,
      cli,
      () => `process.stdout.write(${JSON.stringify(lines)}); setInterval(() => undefined, 1000);`,
      { onEvent: (event, agent) => void agent.stop() },
    );
    await until(() => events.length);
    await wait(100);
    assert.deepEqual(
      events.map(({ type }) => type),
      ['text'],
    );
  });
}

test('codex: the end resolves before the first message', async (t) => {
  const { agent } = await agentIn(t, 'codex', null, { isSent: false });
  assert.equal(await agent.stop(), true);
});
