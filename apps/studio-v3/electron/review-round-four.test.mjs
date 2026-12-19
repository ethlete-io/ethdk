import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { writeChatLog } from './chat-log.mjs';
import { registerStudioIpc, watchRoundFolders } from './studio-ipc.mjs';
import { layoutChangeNeedsFit } from '../src/app/canvas-layout.ts';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-round-four-'));
after(() => rmSync(project, { recursive: true, force: true }));

const fs = createRequire(import.meta.url)('node:fs');
const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (check, tries = 160) => {
  for (let at = 0; at < tries; at++) {
    if (check()) return;
    await wait(25);
  }
  assert.fail('timed out');
};

const patched = async (name, replacement, run) => {
  const original = fs[name];
  fs[name] = replacement(original);
  syncBuiltinESMExports();
  try {
    return await run();
  } finally {
    fs[name] = original;
    syncBuiltinESMExports();
  }
};

const withEnv = async (values, run) => {
  const previous = Object.fromEntries(Object.keys(values).map((name) => [name, process.env[name]]));
  Object.assign(process.env, values);
  try {
    return await run();
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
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

const fakeClaude = (root, body) => {
  const bin = join(root, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { mkdirSync, writeFileSync } = require('node:fs');
const { dirname } = require('node:path');
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
const toolUse = (id, path) => line({ type: 'assistant', message: { id: 'm-' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: path } }] } });
const toolResult = (id) => line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
const turnEnd = () => line({ type: 'result', subtype: 'success', is_error: false, result: '' });
const put = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
let started = false;
process.stdin.on('data', () => {
  if (started) return;
  started = true;
  ${body}
});
setInterval(() => undefined, 1000);
`,
  );
  chmodSync(join(bin, 'claude'), 0o755);

  return bin;
};

test('a write into a folder another chat reserved does not let the losing chat bind it after the owner exits', async () => {
  const root = join(project, 'reserved');
  const design = join(root, '.ethlete', 'design');
  mkdirSync(design, { recursive: true });
  const manifest = join(design, 'x', 'product.json');
  const brief = join(design, 'x', 'start', 'brief.json');
  const bin = fakeClaude(
    root,
    `let owner = true;
  try { mkdirSync(${JSON.stringify(join(root, 'role-a'))}); } catch { owner = false; }
  if (owner) {
    setTimeout(() => {
      put(${JSON.stringify(manifest)}, '{ "name": "X" }');
      toolUse('a1', ${JSON.stringify(manifest)});
      toolResult('a1');
      turnEnd();
      setTimeout(() => process.exit(0), 600);
    }, 100);
  } else {
    toolUse('b1', ${JSON.stringify(brief)});
    setTimeout(() => toolResult('b1'), 300);
    setTimeout(() => turnEnd(), 1300);
  }`,
  );
  await withEnv({ PATH: `${bin}:${process.env.PATH}`, STUDIO_V3_PROJECT: root }, async () => {
    const studio = openStudio(join(root, 'user'));
    try {
      await studio.call('chat:start', { key: 'a' });
      await until(() => existsSync(join(root, 'role-a')), 400);
      await studio.call('chat:start', { key: 'b' });
      await until(() => studio.events.some((event) => event.type === 'product' && event.key === 'a'));
      await until(() => studio.events.some((event) => event.type === 'busy' && event.key === 'b' && !event.busy), 400);

      assert.deepEqual(
        studio.events.filter((event) => event.type === 'product').map((event) => event.key),
        ['a'],
      );
    } finally {
      studio.stop();
    }
  });
});

test('a burst of new folders reopens the product watch once', async () => {
  const folder = join(project, 'burst');
  let opened = 0;
  await patched(
    'watch',
    (original) =>
      (...args) => {
        if (args[1]?.recursive) opened++;
        return original(...args);
      },
    async () => {
      const watcher = await watchRoundFolders(folder, () => undefined);
      try {
        for (let at = 0; at < 8; at++) {
          mkdirSync(join(folder, 'parts', `part-${at}`));
          await wait(12);
        }
        await wait(400);

        assert.equal(opened, 2);
      } finally {
        watcher.close();
      }
    },
  );
});

test('a product watch whose reopen failed is set up again on the next open', async () => {
  const root = join(project, 'reopen-fails');
  const folder = productIn(root, 'p');
  let opened = 0;
  await withEnv({ STUDIO_V3_PROJECT: root }, async () => {
    const studio = openStudio(join(root, 'user'));
    try {
      await patched(
        'watch',
        (original) =>
          (...args) => {
            if (args[1]?.recursive && ++opened > 1) throw new Error('EMFILE');
            return original(...args);
          },
        async () => {
          await studio.call('product:watch', { key: 'k', productId: 'p' });
          mkdirSync(join(folder, 'parts', 'neu'), { recursive: true });
          await wait(400);
        },
      );
      const failed = opened;
      const before = studio.events.length;
      const comment = {
        step: 'richtung',
        round: 1,
        option: 'a',
        optionName: 'A',
        section: null,
        x: 1,
        y: 2,
        text: 'Zu blass',
      };
      await studio.call('comment:add', { key: 'k', productId: 'p', comment });
      const starts = studio.events.slice(before).filter((event) => event.key === 'k' && event.type === 'start');

      assert.equal(starts.length, 1);
      assert.deepEqual(
        starts[0].comments.map((draft) => draft.text),
        ['Zu blass'],
      );
      await patched(
        'watch',
        (original) =>
          (...args) => {
            if (args[1]?.recursive) opened++;
            return original(...args);
          },
        () => studio.call('product:watch', { key: 'k', productId: 'p' }),
      );

      assert.equal(failed, 2);
      assert.equal(opened, 3);
    } finally {
      studio.stop();
    }
  });
});

test('a failed rename of the chat log removes its temp file', async () => {
  const folder = join(project, 'rename-fails');
  const path = join(folder, 'start', 'chat.json');
  writeChatLog(path, []);
  await patched(
    'renameSync',
    () => () => {
      throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
    },
    async () => {
      assert.throws(() => writeChatLog(path, [{ kind: 'agent', id: 'a', text: 'x' }]), /EBUSY/);
    },
  );

  assert.deepEqual(readdirSync(join(folder, 'start')), ['chat.json']);
});

test('a chat log save that throws at quit still closes the product watches', async () => {
  const root = join(project, 'quit-save-fails');
  const folder = productIn(root, 'p');
  const bin = fakeClaude(root, '');
  await withEnv({ PATH: `${bin}:${process.env.PATH}`, STUDIO_V3_PROJECT: root }, async () => {
    const studio = openStudio(join(root, 'user'));
    try {
      await studio.call('product:watch', { key: 'p', productId: 'p' });
      await studio.call('chat:send', { key: 'p', productId: 'p', text: 'hallo' });
      await wait(300);
      await patched(
        'renameSync',
        (original) => (from, to) => {
          if (String(to).endsWith('chat.json')) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
          return original(from, to);
        },
        async () => assert.throws(() => studio.stop(), /EBUSY/),
      );
      const before = studio.events.length;
      copyFileSync(fixture('round-1.json'), join(folder, 'start', 'round-1.json'));
      await wait(500);

      assert.deepEqual(studio.events.slice(before), []);
    } finally {
      studio.stop();
    }
  });
});

test('a project switch while a finished turn stores its base does not watch the old product in the new project', async () => {
  const a = join(project, 'base-switch-a');
  const b = join(project, 'base-switch-b');
  mkdirSync(join(a, '.ethlete', 'design'), { recursive: true });
  productIn(b, 'anders');
  const manifest = join(a, '.ethlete', 'design', 'x', 'product.json');
  const bin = fakeClaude(
    a,
    `put(${JSON.stringify(manifest)}, '{ "name": "X" }');
  toolUse('t1', ${JSON.stringify(manifest)});
  toolResult('t1');
  turnEnd();`,
  );
  await withEnv({ PATH: `${bin}:${process.env.PATH}`, STUDIO_V3_PROJECT: '' }, async () => {
    mkdirSync(join(a, 'user'), { recursive: true });
    writeFileSync(join(a, 'user', 'studio-v3-project.json'), JSON.stringify({ project: a }));
    const studio = openStudio(join(a, 'user'), b);
    let configRenames = 0;
    let switched = false;
    try {
      const rename = fs.promises.rename;
      fs.promises.rename = async (from, to) => {
        if (String(to).endsWith('config.json') && ++configRenames === 2) {
          await studio.call('project:open');
          switched = true;
        }
        return rename(from, to);
      };
      syncBuiltinESMExports();
      try {
        await studio.call('chat:start', { key: 'n', base: 'sdk' });
        await until(() => switched);
        await wait(500);
      } finally {
        fs.promises.rename = rename;
        syncBuiltinESMExports();
      }

      assert.equal(existsSync(join(b, '.ethlete', 'design', 'x')), false);
    } finally {
      studio.stop();
    }
  });
});

test('one product open in two chats has one watch that updates both', async () => {
  const root = join(project, 'two-keys');
  const folder = productIn(root, 'p');
  let opened = 0;
  await withEnv({ STUDIO_V3_PROJECT: root }, async () => {
    const studio = openStudio(join(root, 'user'));
    try {
      await patched(
        'watch',
        (original) =>
          (...args) => {
            if (args[1]?.recursive) opened++;
            return original(...args);
          },
        async () => {
          await studio.call('product:watch', { key: 'new-1', productId: 'p' });
          await studio.call('product:watch', { key: 'p', productId: 'p' });
        },
      );
      const before = studio.events.length;
      copyFileSync(fixture('round-1.json'), join(folder, 'start', 'round-1.json'));
      await wait(500);
      const started = studio.events.slice(before).filter((event) => event.type === 'start');

      assert.equal(opened, 1);
      assert.deepEqual(started.map((event) => event.key).sort(), ['new-1', 'p']);
    } finally {
      studio.stop();
    }
  });
});

test('two chats opening the same product at once leave no watch behind after a project switch', async () => {
  const root = join(project, 'concurrent-open');
  const other = join(project, 'concurrent-open-next');
  productIn(root, 'p');
  mkdirSync(other, { recursive: true });
  mkdirSync(join(root, 'user'), { recursive: true });
  let live = 0;
  await withEnv({ STUDIO_V3_PROJECT: root }, async () => {
    const studio = openStudio(join(root, 'user'), other);
    try {
      await patched(
        'watch',
        (original) =>
          (...args) => {
            const handle = original(...args);
            if (!args[1]?.recursive) return handle;
            live++;
            const close = handle.close.bind(handle);
            handle.close = () => {
              live--;
              close();
            };
            return handle;
          },
        async () => {
          await Promise.all([
            studio.call('product:watch', { key: 'new-1', productId: 'p' }),
            studio.call('product:watch', { key: 'p', productId: 'p' }),
          ]);
          assert.equal(live, 1);
          await studio.call('project:open');
        },
      );

      assert.equal(live, 0);
    } finally {
      studio.stop();
    }
  });
});

test('a layout change while the canvas has zero height keeps a manual zoom', () => {
  const layout = {
    rows: [],
    frames: [{ id: 'f', selectId: 'f', x: 600, y: 0, w: 100, h: 100 }],
    bounds: { width: 700, height: 100 },
    zoom: 1,
  };
  const view = { scale: 2, tx: 0, ty: 0, width: 400 };

  assert.equal(layoutChangeNeedsFit(layout, { ...view, height: 0 }), false);
  assert.equal(layoutChangeNeedsFit(layout, { ...view, height: 400 }), true);
});
