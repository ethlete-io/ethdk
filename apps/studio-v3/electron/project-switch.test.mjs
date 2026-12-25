import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { registerStudioIpc } from './studio-ipc.mjs';
import { readViewState } from './view-state.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';

const fixture = fileURLToPath(new URL('./fixtures/agent-reply.jsonl', import.meta.url));
const REPLY = 'Frischling ist angelegt';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (check()) return;
    await wait(25);
  }
  assert.fail('timed out');
};

const productOf = async (project, id, name) => {
  const folder = join(project, '.ethlete', 'design', id);
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'product.json'), JSON.stringify({ name }));

  return folder;
};

const setUp = async (name, agentScript) => {
  const dir = await mkdtemp(join(tmpdir(), `studio-v3-${name}-`));
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), agentScript);
  await chmod(join(bin, 'claude'), 0o755);
  const a = join(dir, 'a');
  const b = join(dir, 'b');
  const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${bin}:${previous.path}`;
  process.env.STUDIO_V3_PROJECT = a;
  const restore = async () => {
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
    await rm(dir, { recursive: true });
  };

  return { dir, a, b, restore };
};

const openStudio = (dir, next, onEvent = () => undefined, onProject = undefined, stillsOf = undefined) => {
  const handlers = new Map();
  const events = [];
  const call = (name, request) => handlers.get(name)({}, request);
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [next] }) },
    app: { getPath: () => dir },
    onProject,
    stillsOf,
    window: {
      isDestroyed: () => false,
      webContents: {
        on: () => undefined,
        send: (_channel, event) => {
          events.push(event);
          onEvent(event, call);
        },
      },
    },
  });

  return { call, events, stop };
};

test('a late reply of the old project agent never lands in the newly opened project', async () => {
  const setup = await setUp(
    'late-reply',
    `#!/usr/bin/env node
const { readFileSync, writeFileSync } = require('node:fs');
process.on('SIGTERM', () => undefined);
process.stdin.once('data', () => {
  writeFileSync('heard', '');
  setTimeout(() => {
    process.stdout.write(readFileSync(${JSON.stringify(fixture)}, 'utf8'));
    setTimeout(() => process.exit(0), 100);
  }, 300);
});
setInterval(() => undefined, 1000);
`,
  );
  const { dir, a, b } = setup;
  const inA = await productOf(a, 'frischling', 'Frischling');
  const inB = await productOf(b, 'frischling', 'Frischling B');
  const studio = openStudio(dir, b);
  try {
    await studio.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Zahnpasta' });
    await until(() => existsSync(join(inA, 'heard')));
    const opened = await studio.call('project:open');
    assert.equal(opened.path, b);
    await wait(800);

    const chat = await readFile(join(inB, 'start', 'chat.json'), 'utf8').catch(() => '');
    assert.equal(chat.includes(REPLY), false);
    assert.equal(
      studio.events.some((event) => event.type === 'text'),
      false,
    );
  } finally {
    await studio.stop();
    await setup.restore();
  }
});

test('an action of the old project UI during a pending switch never applies to the new project', async () => {
  const setup = await setUp('pending-switch', '#!/usr/bin/env node\nsetInterval(() => undefined, 1000);\n');
  const { dir, a, b } = setup;
  await productOf(a, 'frischling', 'Frischling');
  const inB = await productOf(b, 'frischling', 'Frischling B');
  await writeSplitPage(inB, {
    'pages/start/page.html': ['eins', 'zwei']
      .map((id) => `<section studio-element-${id} data-section="${id}" data-name="${id}"></section>`)
      .join('\n'),
    'pages/start/page.css': '',
    'pages/start/page.component.ts': 'export class Seite {}',
    ...Object.fromEntries(
      ['eins', 'zwei'].flatMap((id) => [
        [`elements/${id}/${id}.json`, JSON.stringify({ name: id, page: 'start', tag: 'section' })],
        [`elements/${id}/${id}.html`, '<p>x</p>'],
        [`elements/${id}/${id}.css`, ''],
      ]),
    ),
  });
  const pagePath = join(inB, 'pages', 'start', 'page.html');
  let release;
  const pending = new Promise((resolve) => (release = resolve));
  const studio = openStudio(dir, b, undefined, () => pending);
  try {
    const opening = studio.call('project:open');
    await wait(50);
    await assert.rejects(
      studio.call('section:move', { key: 'frischling', productId: 'frischling', section: 'eins', delta: 1, text: 't' }),
      /gewechselt/,
    );
    release();
    await opening;
    assert.deepEqual(
      [...(await readFile(pagePath, 'utf8')).matchAll(/data-section="([^"]+)"/gu)].map((match) => match[1]),
      ['eins', 'zwei'],
    );
  } finally {
    release();
    await studio.stop();
    await wait(200);
    await setup.restore();
  }
});

test('a message whose video is still saved during a switch stays in its own project', async () => {
  const setup = await setUp('message-with-files', '#!/usr/bin/env node\nsetInterval(() => undefined, 1000);\n');
  const { dir, a, b } = setup;
  const [inA, inB] = [await productOf(a, 'frischling', 'A'), await productOf(b, 'frischling', 'B')];
  const reading = Promise.withResolvers();
  const read = Promise.withResolvers();
  const stillsOf = async () => {
    reading.resolve();

    return read.promise;
  };
  const studio = openStudio(dir, b, undefined, undefined, stillsOf);
  const chatIn = (folder) => readFile(join(folder, 'start', 'chat.json'), 'utf8').catch(() => '');
  try {
    const path = fileURLToPath(new URL('./fixtures/clip.webm', import.meta.url));
    const request = { key: 'frischling', productId: 'frischling' };
    const picked = [{ path, name: 'clip.webm' }];
    const sending = studio.call('chat:send', { ...request, text: 'Mit Film', picked, messageId: 'm' });
    await reading.promise;
    await studio.call('project:open');
    const seen = studio.events.length;
    read.resolve([]);
    await sending;

    assert.equal((await chatIn(inB)).includes('Mit Film'), false);
    assert.equal((await chatIn(inA)).includes('Mit Film'), true);
    assert.deepEqual(studio.events.slice(seen), []);
  } finally {
    read.resolve([]);
    await studio.stop();
    await setup.restore();
  }
});

test('open in editor starts code with the open project, without a path from the renderer', async () => {
  const setup = await setUp('editor', '');
  const { dir, a } = setup;
  const written = join(dir, 'code-args.json');
  await writeFile(
    join(dir, 'bin', 'code'),
    `#!/usr/bin/env node
require('node:fs').writeFileSync(${JSON.stringify(written)}, JSON.stringify(process.argv.slice(2)));
`,
  );
  await chmod(join(dir, 'bin', 'code'), 0o755);
  const studio = openStudio(dir, a);
  try {
    await studio.call('project:open-in-editor', '/elsewhere');
    await until(() => existsSync(written) && readFileSync(written, 'utf8').endsWith(']'));
    assert.deepEqual(JSON.parse(readFileSync(written, 'utf8')), [a]);
  } finally {
    await studio.stop();
    await setup.restore();
  }
});

test('a closing Studio writes the view it was told last', async () => {
  const setup = await setUp('view-at-close', '');
  const { dir, a } = setup;
  await productOf(a, 'frischling', 'Frischling');
  const studio = openStudio(dir, a);
  const told = [false, true].map((folded) =>
    studio.call('view:remember', { productId: 'frischling', sections: { pages: { height: 128, folded } } }),
  );
  try {
    await studio.stop();

    const view = await readViewState(join(dir, 'studio-v3-view.json'), { project: a, productIds: ['frischling'] });
    assert.deepEqual(view.sections, { frischling: { pages: { height: 128, folded: true } } });
  } finally {
    await Promise.all(told);
    await setup.restore();
  }
});
