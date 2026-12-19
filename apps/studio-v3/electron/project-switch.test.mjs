import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire, syncBuiltinESMExports } from 'node:module';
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

test('a project lookup that finishes after a switch never shows the old products under the new path', async () => {
  const setup = await setUp(
    'stale-lookup',
    `#!/usr/bin/env node
const { readFileSync } = require('node:fs');
process.stdin.once('data', () => process.stdout.write(readFileSync(${JSON.stringify(fixture)}, 'utf8')));
setInterval(() => undefined, 1000);
`,
  );
  const { dir, a, b } = setup;
  await productOf(a, 'frischling', 'Frischling');
  await productOf(b, 'anders', 'Anders');
  let switched = false;
  const studio = openStudio(dir, b, (event, call) => {
    if (switched || event.type !== 'busy' || event.busy) return;
    switched = true;
    void call('project:open');
  });
  try {
    await studio.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Zahnpasta' });
    await until(() => switched);
    await wait(400);

    const shown = studio.events.filter((event) => event.type === 'project').map((event) => event.project);
    for (const info of shown) {
      assert.deepEqual(
        [info.path, info.products.map((product) => product.id)],
        info.path === b ? [b, ['anders']] : [a, ['frischling']],
      );
    }
    assert.equal(
      shown.some((info) => info.path === a),
      false,
    );
  } finally {
    studio.stop();
    await setup.restore();
  }
});

test('a chat log that cannot be saved keeps the project, its chats and the running turn', async () => {
  const setup = await setUp(
    'locked-log',
    `#!/usr/bin/env node
const { readFileSync } = require('node:fs');
process.stdin.once('data', () => {
  setTimeout(() => process.stdout.write(readFileSync(${JSON.stringify(fixture)}, 'utf8')), 300);
});
setInterval(() => undefined, 1000);
`,
  );
  const { dir, a, b } = setup;
  await productOf(a, 'frischling', 'Frischling');
  await productOf(b, 'anders', 'Anders');
  const studio = openStudio(dir, b);
  const fs = createRequire(import.meta.url)('node:fs');
  const original = fs.renameSync;
  try {
    await studio.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Zahnpasta' });
    await studio.call('chat:start', { key: 'neu' });
    fs.renameSync = (from, to) => {
      if (String(to).endsWith('chat.json')) throw Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' });
      return original(from, to);
    };
    syncBuiltinESMExports();
    let opened;
    try {
      opened = await studio.call('project:open');
    } finally {
      fs.renameSync = original;
      syncBuiltinESMExports();
    }
    await until(() => studio.events.some((event) => event.key === 'neu' && event.type === 'busy' && !event.busy));

    assert.equal(opened.path, a);
    assert.equal(
      studio.events.some((event) => event.key === 'neu' && event.type === 'text'),
      true,
    );
    assert.equal(
      studio.events.some((event) => event.key === 'frischling' && event.type === 'error' && /EBUSY/.test(event.text)),
      true,
    );
  } finally {
    studio.stop();
    await setup.restore();
  }
});

test('a chat log that stays locked reports each background save and keeps the reply for the next flush', async () => {
  const setup = await setUp(
    'locked-streaming',
    `#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const lines = readFileSync(${JSON.stringify(fixture)}, 'utf8').trimEnd().split('\\n');
process.stdin.once('data', () => {
  setTimeout(() => process.stdout.write(lines.slice(0, -1).join('\\n') + '\\n'), 300);
  setTimeout(() => process.stdout.write(lines.at(-1) + '\\n'), 1100);
});
setInterval(() => undefined, 1000);
`,
  );
  const { dir, a, b } = setup;
  const inA = await productOf(a, 'frischling', 'Frischling');
  await productOf(b, 'anders', 'Anders');
  const studio = openStudio(dir, b);
  const fs = createRequire(import.meta.url)('node:fs');
  const original = fs.renameSync;
  const locked = () =>
    studio.events.filter((event) => event.key === 'frischling' && event.type === 'error' && /EBUSY/.test(event.text));
  try {
    await studio.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Zahnpasta' });
    fs.renameSync = (from, to) => {
      if (String(to).endsWith('chat.json')) throw Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' });
      return original(from, to);
    };
    syncBuiltinESMExports();
    try {
      await until(() => locked().length > 0);
      const afterStream = locked().length;
      await until(() =>
        studio.events.some((event) => event.key === 'frischling' && event.type === 'busy' && !event.busy),
      );

      assert.equal(locked().length > afterStream, true);
    } finally {
      fs.renameSync = original;
      syncBuiltinESMExports();
    }
    await studio.call('project:open');

    assert.equal((await readFile(join(inA, 'start', 'chat.json'), 'utf8')).includes(REPLY), true);
  } finally {
    studio.stop();
    await setup.restore();
  }
});
