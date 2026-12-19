import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { registerStudioIpc } from './studio-ipc.mjs';

const SETTLE_MS = 1000;
const request = { key: 'frischling', productId: 'frischling' };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (await check()) return;
    await sleep(25);
  }
  assert.fail('timed out');
};

const projectIn = async (dir, name) => {
  const project = join(dir, name);
  const folder = join(project, '.ethlete', 'design', 'frischling');
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'product.json'), '{ "name": "Frischling" }');
  await writeFile(join(folder, 'start', 'questions.json'), '{ "step": "richtung", "questions": [] }');
  await copyFile(
    fileURLToPath(new URL('./fixtures/round-1.json', import.meta.url)),
    join(folder, 'start', 'round-1.json'),
  );

  return project;
};

const studioWith = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-queued-stop-'));
  const bin = join(dir, 'bin');
  const starts = join(dir, 'starts.jsonl');
  await mkdir(bin);
  for (const cli of ['claude', 'codex']) {
    await writeFile(
      join(bin, cli),
      `#!${process.execPath}
require('node:fs').appendFileSync(${JSON.stringify(starts)}, JSON.stringify({ cli: ${JSON.stringify(cli)}, cwd: process.cwd() }) + '\\n');
process.stdin.resume();
setTimeout(() => process.exit(0), ${SETTLE_MS * 3});
`,
    );
    await chmod(join(bin, cli), 0o755);
  }
  const project = await projectIn(dir, 'project');
  const other = await projectIn(dir, 'other');
  const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${bin}:${previous.path}`;
  delete process.env.STUDIO_V3_PROJECT;
  await writeFile(join(dir, 'studio-v3-project.json'), JSON.stringify({ project }));
  const handlers = new Map();
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [other] }) },
    app: { getPath: () => dir },
    window: { isDestroyed: () => false, webContents: { on: () => undefined, send: () => undefined } },
  });
  t.after(async () => {
    stop();
    process.env.PATH = previous.path;
    if (previous.project !== undefined) process.env.STUDIO_V3_PROJECT = previous.project;
    await rm(dir, { recursive: true, force: true });
  });
  const started = async () =>
    (await readFile(starts, 'utf8').catch(() => ''))
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));

  return {
    call: (name, payload) => handlers.get(name)({}, payload),
    stop,
    started,
    settled: async (pending) => {
      const results = await Promise.allSettled(pending);
      assert.deepEqual(
        results.filter((result) => result.status === 'rejected'),
        [],
      );
      await sleep(SETTLE_MS);

      return started();
    },
  };
};

test('a chat message sent right before Studio stops starts no agent', async (t) => {
  const studio = await studioWith(t);
  const pending = studio.call('chat:send', { ...request, text: 'Wärmer' });
  studio.stop();

  assert.deepEqual(await studio.settled([pending]), []);
});

test('an adopted option whose turn is still queued when Studio stops starts no agent', async (t) => {
  const studio = await studioWith(t);
  const pending = studio.call('option:adopt', {
    ...request,
    step: 'richtung',
    round: 1,
    id: 'a',
    text: 'Richtung „Klar“ übernommen.',
  });
  studio.stop();

  assert.deepEqual(await studio.settled([pending]), []);
});

test('a message queued behind a running turn starts no second agent after Studio stops', async (t) => {
  const studio = await studioWith(t);
  await studio.call('chat:send', { ...request, text: 'Wärmer' });
  await until(async () => (await studio.started()).length === 1);
  const pending = studio.call('chat:send', { ...request, text: 'Ruhiger' });
  studio.stop();

  assert.equal((await studio.settled([pending])).length, 1);
});

test('a message queued before a project switch starts no agent in either project', async (t) => {
  const studio = await studioWith(t);
  const pending = studio.call('chat:send', { ...request, text: 'Wärmer' });
  const switched = studio.call('project:open');

  assert.deepEqual(await studio.settled([pending, switched]), []);
});
