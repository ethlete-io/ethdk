import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption, registerStudioIpc, watchRoundFolders } from './studio-ipc.mjs';
import { resizeNeedsFit } from '../src/app/canvas-layout.ts';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-round-three-'));
after(() => rmSync(project, { recursive: true, force: true }));

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (check, tries = 120) => {
  for (let at = 0; at < tries; at++) {
    if (check()) return;
    await wait(25);
  }
  assert.fail('timed out');
};

const withProject = async (root, run) => {
  const previous = process.env.STUDIO_V3_PROJECT;
  process.env.STUDIO_V3_PROJECT = root;
  try {
    return await run();
  } finally {
    if (previous === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous;
  }
};

const openStudio = (userData, next = null) => {
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [next] }) },
    app: { getPath: () => userData },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_channel, event) => events.push(event) },
    },
  });

  return { call: (name, request) => handlers.get(name)({}, request), events, stop };
};

const productIn = (root, id) => {
  const folder = join(root, '.ethlete', 'design', id);
  mkdirSync(join(folder, 'start'), { recursive: true });
  writeFileSync(join(folder, 'product.json'), JSON.stringify({ name: id }));

  return folder;
};

test('a watch that is starting or queued at a project switch creates no old product folder in the new project', async () => {
  const a = join(project, 'switch-a');
  const b = join(project, 'switch-b');
  const alpha = productIn(a, 'alpha');
  productIn(a, 'beta');
  productIn(b, 'anders');
  mkdirSync(join(project, 'switch-user'));
  await withProject(a, async () => {
    const studio = openStudio(join(project, 'switch-user'), b);
    try {
      const watches = [
        studio.call('product:watch', { key: 'k', productId: 'alpha' }),
        studio.call('product:watch', { key: 'k', productId: 'beta' }),
      ];
      assert.equal((await studio.call('project:open')).path, b);
      await Promise.allSettled(watches);
      await wait(300);
      const before = studio.events.length;
      copyFileSync(fixture('round-1.json'), join(alpha, 'start', 'round-1.json'));
      await wait(500);

      assert.equal(existsSync(join(b, '.ethlete', 'design', 'alpha')), false);
      assert.equal(existsSync(join(b, '.ethlete', 'design', 'beta')), false);
      assert.deepEqual(studio.events.slice(before), []);
    } finally {
      studio.stop();
    }
  });
});

test('a setup that fails because pages is a file leaves no watcher behind', async () => {
  const folder = join(project, 'pages-file');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'pages'), '');
  const changes = [];

  await assert.rejects(watchRoundFolders(folder, () => changes.push(1)));
  mkdirSync(join(folder, 'start'), { recursive: true });
  writeFileSync(join(folder, 'start', 'round-1.json'), '{}');
  await wait(300);

  assert.equal(changes.length, 0);
});

test('a replaced pages folder keeps its live updates', async () => {
  const folder = join(project, 'pages-replaced');
  const changes = [];
  const watcher = await watchRoundFolders(folder, () => changes.push(1));
  try {
    renameSync(join(folder, 'pages'), join(folder, 'pages-old'));
    mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
    await wait(300);
    changes.length = 0;
    writeFileSync(join(folder, 'pages', 'start', 'header-round-1.json'), '{}');
    await wait(300);

    assert.ok(changes.length > 0);
  } finally {
    watcher.close();
  }
});

test('a chat whose first write went into a folder that never became a product binds the product it created', async () => {
  const root = join(project, 'claim');
  const design = join(root, '.ethlete', 'design');
  const bin = join(root, 'bin');
  mkdirSync(design, { recursive: true });
  mkdirSync(bin);
  const line = (entry) => JSON.stringify(entry);
  const write = (id, path) => [
    line({
      type: 'assistant',
      message: { id: `m-${id}`, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: path } }] },
    }),
    line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } }),
  ];
  const alphaBrief = join(design, 'alpha', 'start', 'brief.json');
  const betaManifest = join(design, 'beta', 'product.json');
  const reply = [
    ...write('t1', alphaBrief),
    ...write('t2', betaManifest),
    line({ type: 'result', subtype: 'success', is_error: false, result: '' }),
  ].join('\n');
  writeFileSync(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { mkdirSync, writeFileSync } = require('node:fs');
const { dirname } = require('node:path');
let done = false;
process.stdin.on('data', () => {
  if (done) return;
  done = true;
  mkdirSync(dirname(${JSON.stringify(alphaBrief)}), { recursive: true });
  writeFileSync(${JSON.stringify(alphaBrief)}, '{}');
  mkdirSync(dirname(${JSON.stringify(betaManifest)}), { recursive: true });
  writeFileSync(${JSON.stringify(betaManifest)}, '{ "name": "Beta" }');
  process.stdout.write(${JSON.stringify(`${reply}\n`)});
});
setInterval(() => undefined, 1000);
`,
  );
  chmodSync(join(bin, 'claude'), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try {
    await withProject(root, async () => {
      const studio = openStudio(join(root, 'user'));
      try {
        await studio.call('chat:start', { key: 'neu' });
        await until(() => studio.events.some((event) => event.type === 'product'));

        assert.equal(studio.events.find((event) => event.type === 'product').productId, 'beta');
      } finally {
        studio.stop();
      }
    });
  } finally {
    process.env.PATH = path;
  }
});

test('a foreign save between the two page reads of a change adopt keeps the next-round reply', async () => {
  const folder = join(project, 'foreign-save');
  const pageDir = join(folder, 'pages', 'start');
  const pagePath = join(pageDir, 'page.json');
  mkdirSync(pageDir, { recursive: true });
  copyFileSync(fixture('page.json'), pagePath);
  copyFileSync(fixture('header-round-1.json'), join(pageDir, 'header-round-1.json'));
  const page = JSON.parse(readFileSync(pagePath, 'utf8'));
  writeFileSync(
    join(pageDir, 'walk.json'),
    JSON.stringify(Object.fromEntries(page.sections.map((section) => [section.id, 'kept']))),
  );
  const hero = page.sections.find((section) => section.id === 'hero');
  const saved = { ...page, sections: [...page.sections, { ...hero, id: 'hero-neu' }] };
  const fsPromises = createRequire(import.meta.url)('node:fs').promises;
  const original = fsPromises.readFile;
  let pageReads = 0;
  fsPromises.readFile = async (...args) => {
    const result = await original(...args);
    if (args[0] === pagePath && ++pageReads === 2) writeFileSync(pagePath, JSON.stringify(saved));
    return result;
  };
  syncBuiltinESMExports();
  try {
    const adopted = await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'b' });

    assert.equal(pageReads >= 2, true);
    assert.equal(JSON.parse(readFileSync(pagePath, 'utf8')).sections.at(-1).id, 'hero-neu');
    assert.equal(adopted.replyRepeatsEvent, false);
  } finally {
    fsPromises.readFile = original;
    syncBuiltinESMExports();
  }
});

test('a canvas collapsed to zero width keeps a manual zoom', () => {
  const layout = {
    rows: [],
    frames: [{ id: 'f', selectId: 'f', x: 600, y: 0, w: 100, h: 100 }],
    bounds: { width: 700, height: 100 },
    zoom: 1,
  };
  const zoomed = { scale: 2, tx: 0, ty: 0, height: 400 };

  assert.equal(resizeNeedsFit(layout, { moved: true, ...zoomed, width: 0 }), false);
  assert.equal(resizeNeedsFit(layout, { moved: false, ...zoomed, width: 0 }), false);
});
