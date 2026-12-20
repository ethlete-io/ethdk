import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { registerStudioIpc } from './studio-ipc.mjs';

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

const openStudio = (dir, next, onEvent = () => undefined) => {
  const handlers = new Map();
  const events = [];
  const call = (name, request) => handlers.get(name)({}, request);
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [next] }) },
    app: { getPath: () => dir },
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
    studio.stop();
    await setup.restore();
  }
});

test('a project switch drops the markup findings of the old project, also for a product of the same name', async () => {
  const setup = await setUp(
    'old-findings',
    `#!/usr/bin/env node
const { appendFileSync } = require('node:fs');
const emit = (value) => process.stdout.write(JSON.stringify(value) + '\\n');
process.stdin.on('data', (chunk) => {
  const text = JSON.parse(chunk.toString().trim()).message.content;
  appendFileSync('heard.log', JSON.stringify(text) + '\\n');
  emit({ type: 'result', subtype: 'success', is_error: false, result: 'ok' });
});
setInterval(() => undefined, 1000);
`,
  );
  const { dir, a, b } = setup;
  const page = {
    sections: [
      {
        id: 'kopf',
        name: 'Kopf',
        purpose: 'p',
        why: 'w',
        html: '<header><div class="cta">Los</div></header>',
        css: '',
      },
    ],
    replies: ['Mehr'],
  };
  const sdkProductOf = async (project, withFinding) => {
    const folder = await productOf(project, 'sdk', 'sdk');
    await mkdir(join(folder, 'pages', 'start'), { recursive: true });
    const clean = { sections: [{ ...page.sections[0], html: '<header><p>Los</p></header>' }], replies: ['Mehr'] };
    await writeFile(join(folder, 'pages', 'start', 'page.json'), JSON.stringify(withFinding ? page : clean));
    await writeFile(
      join(project, '.ethlete', 'design', 'config.json'),
      JSON.stringify({ products: { sdk: { base: '@ethlete/components' } } }),
    );

    return folder;
  };
  await sdkProductOf(a, true);
  const inB = await sdkProductOf(b, false);
  const studio = openStudio(dir, b);
  try {
    await studio.call('product:watch', { key: 'sdk', productId: 'sdk' });
    await wait(800);
    await studio.call('project:open');
    await studio.call('product:watch', { key: 'sdk', productId: 'sdk' });
    await wait(800);
    await studio.call('chat:send', { key: 'sdk', productId: 'sdk', text: 'Hallo' });
    await until(() => existsSync(join(inB, 'heard.log')));
    const heard = await readFile(join(inB, 'heard.log'), 'utf8');
    assert.doesNotMatch(heard, /zeichnet SDK-Teile von Hand/u);
  } finally {
    studio.stop();
    await setup.restore();
  }
});
