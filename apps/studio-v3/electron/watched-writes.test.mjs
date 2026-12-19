import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, copyFile, mkdir, mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { registerStudioIpc, useTextWriter } from './studio-ipc.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

const openStudio = (project) => {
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => project },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_channel, event) => events.push(event) },
    },
  });

  return { call: (name, request) => handlers.get(name)({}, request), events, stop };
};

test('product:watch during an answers.json write sees the old answers, so a settled question stays closed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-watched-'));
  const bin = join(dir, 'bin');
  const project = join(dir, 'project');
  const folder = join(project, '.ethlete', 'design', 'frischling');
  const answersPath = join(folder, 'start', 'answers.json');
  await mkdir(bin);
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'product.json'), '{ "name": "Frischling" }');
  await copyFile(fixture('questions.json'), join(folder, 'start', 'questions.json'));
  await writeFile(answersPath, '{ "audience": ["erwachsene"] }\n');
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { readFileSync } = require('node:fs');
process.stdin.on('data', () => process.stdout.write(readFileSync(${JSON.stringify(fixture('agent-reply.jsonl'))}, 'utf8')));
setInterval(() => undefined, 1000);
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${bin}:${previous.path}`;
  process.env.STUDIO_V3_PROJECT = project;
  const studio = openStudio(dir);
  let restoreWriter = () => undefined;

  try {
    let release = () => undefined;
    let truncated = () => undefined;
    const written = new Promise((resolve) => (release = resolve));
    const reachedTruncation = new Promise((resolve) => (truncated = resolve));
    restoreWriter = useTextWriter(async (path, text) => {
      const handle = await open(path, 'w');
      try {
        if (path.includes('answers.json')) {
          truncated();
          await written;
        }
        await handle.writeFile(text);
      } finally {
        await handle.close();
      }
    });
    const answering = studio.call('chat:answer', {
      key: 'frischling',
      productId: 'frischling',
      answers: { feeling: ['frisch'] },
      text: 'Antworten',
    });
    await Promise.race([
      reachedTruncation,
      new Promise((_resolve, reject) => setTimeout(() => reject(new Error('answers.json was not staged')), 3000)),
    ]);
    await studio.call('product:watch', { key: 'frischling', productId: 'frischling' });
    const reopened = studio.events.filter((event) => event.type === 'questions' || event.type === 'error');
    release();
    await answering;

    assert.deepEqual(reopened, []);
    assert.deepEqual(JSON.parse(await readFile(answersPath, 'utf8')), {
      audience: ['erwachsene'],
      feeling: ['frisch'],
    });
  } finally {
    restoreWriter();
    studio.stop();
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
    await rm(dir, { recursive: true });
  }
});
