import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { INITIAL, reduce } from '../src/app/chat-reduce.ts';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { JOURNAL } from './start-page-replace.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const KEY = 'a';

/** Lets every change end only once `isShown`, so the window has its state before its line. */
const endChangesAfter = (t, isShown) => {
  const { rm } = fs;
  fs.rm = async (path, options) => {
    if (String(path).endsWith(JOURNAL)) for (let tries = 0; tries < 200 && !isShown(); tries++) await delay(25);

    return rm(path, options);
  };
  syncBuiltinESMExports();
  t.after(() => {
    fs.rm = rm;
    syncBuiltinESMExports();
  });
};

for (const pick of PICKS) {
  test(`${pick.section}: a change whose state came before its line can be undone, and so can the one before it`, async (t) => {
    const project = await fs.mkdtemp(join(tmpdir(), 'studio-v3-undo-shown-'));
    const folder = join(project, '.ethlete', 'design', KEY);
    await writeSectionPick(folder, pick, { replaces: true });
    const previous = { ...process.env };
    Object.assign(process.env, { STUDIO_V3_PROJECT: project, STUDIO_V3_RECORD: '', STUDIO_V3_AGENT_LOG: '' });
    for (const level of ['error', 'info']) t.mock.method(console, level, () => undefined);
    const handlers = new Map();
    let state = [
      { type: 'project', project: { path: project, name: 'a', products: [], view: {} } },
      { type: 'open', key: KEY, productId: KEY, step: 'startseite' },
    ].reduce(reduce, INITIAL);
    let shown = 0;
    let shownAt = 0;
    const stop = registerStudioIpc({
      ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
      dialog: {},
      app: { getPath: () => project },
      window: {
        isDestroyed: () => false,
        webContents: {
          on: () => undefined,
          send: (_name, event) => {
            state = reduce(state, event);
            if (event.type !== 'start') return;
            shown += 1;
            shownAt = Date.now();
          },
        },
      },
    });
    t.after(async () => {
      await stop();
      process.env = previous;
      await fs.rm(project, { recursive: true, force: true, maxRetries: 5 });
    });
    const call = (channel, more) => handlers.get(channel)({}, { key: KEY, productId: KEY, ...more });
    await call('product:watch');
    let before = shown;
    endChangesAfter(t, () => shown > before && Date.now() - shownAt > 500);
    const change = async (channel, more) => {
      before = shown;
      await call(channel, more);
      const { undoId } = await startStateOf(folder);
      assert.equal(state.chats[KEY].undoId, undoId, `${channel}: the window offers the undo of the newest change`);

      return undoId;
    };
    const { section } = pick;
    const { sections } = (await startStateOf(folder)).page;
    const delta = sections.at(-1).id === section ? -1 : 1;

    const first = await change('section:move', { section, delta, text: 'Verschoben.' });
    assert.ok(first);
    const second = await change('section:move', { section, delta: -delta, text: 'Zurück.' });
    assert.ok(second && second !== first);
    assert.equal(await change('change:undo', { id: second }), first);
  });
}
