import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setImmediate, setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chatLogPathOf, readChatLog, writeChatLog } from './chat-log.mjs';
import { writeSplitHeaderPage } from './fixtures/split-header.mjs';
import { adoptedScaleOf, spacingCssOf } from './spacing.mjs';
import { historyOf, statesDirOf } from './states.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

const studioWith = async (t, productIds) => {
  const project = await mkdtemp(join(tmpdir(), 'studio-v3-queue-'));
  const folderOf = (productId) => join(project, '.ethlete', 'design', productId);
  for (const productId of productIds) {
    await writeSplitHeaderPage(folderOf(productId));
    await mkdir(join(folderOf(productId), 'start'), { recursive: true });
    await cp(fixture('spacing-round-1.json'), join(folderOf(productId), 'start', 'spacing-round-1.json'));
  }
  const bin = join(project, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!${process.execPath}\nprocess.stdin.resume();\n`, { mode: 0o755 });
  await writeFile(join(project, 'studio-v3-agent.json'), JSON.stringify({ cli: 'claude' }));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(project, 'claude-config'),
  });
  t.mock.method(console, 'error', () => undefined);
  t.mock.method(console, 'info', () => undefined);
  const handlers = new Map();
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => project },
    window: { isDestroyed: () => false, webContents: { on: () => undefined, send: () => undefined } },
  });
  t.after(async () => {
    await stop();
    process.env = previous;
    await rm(project, { recursive: true, force: true, maxRetries: 5 });
  });

  return {
    project,
    folderOf,
    call: (channel, productId, more) => handlers.get(channel)({}, { key: productId, productId, ...more }),
  };
};
const scaleIds = JSON.parse(await readFile(fixture('spacing-round-1.json'), 'utf8')).scales.map(({ id }) => id);
const spacingPick = (id) => ({ step: 'abstaende', round: 1, id, text: `Abstand ${id}.` });
const PRINCIPLE = 'Ruhig bleiben.';
const removed = { text: PRINCIPLE };
const withPrinciple = (folder) =>
  writeFile(join(folder, 'start', 'brief.json'), JSON.stringify({ principles: [PRINCIPLE] }));

test('two foundation picks at once leave the files of one of them', async (t) => {
  const { folderOf, call } = await studioWith(t, ['a']);
  const spacing = join(folderOf('a'), 'foundations', 'spacing');
  for (let round = 0; round < 25; round++) {
    await Promise.all([0, 1, 0, 1].map((index) => call('option:adopt', 'a', spacingPick(scaleIds[index]))));
    const json = await readFile(join(spacing, 'spacing.json'), 'utf8');

    assert.equal(await readFile(join(spacing, 'spacing.css'), 'utf8'), spacingCssOf(adoptedScaleOf(json)));
  }
});

test('a pick made while another one lands is a step of its own to go back', async (t) => {
  const products = Array.from({ length: 12 }, (_, index) => `p${index}`);
  const { project, call } = await studioWith(t, products);
  for (const [index, productId] of products.entries()) {
    const pick = call('option:adopt', productId, spacingPick(scaleIds[0]));
    await delay(index);
    await Promise.all([pick, call('option:adopt', productId, spacingPick(scaleIds[1]))]);

    const { states, current } = await historyOf(statesDirOf(project, project, productId));
    const last = states.find(({ id }) => id === current);
    const one = states.find(({ id }) => id === last.parent);
    assert.deepEqual([last.ids.length, one?.ids.length, !!one?.parent], [1, 1, true], `the steps of ${productId}`);
  }
});

test('a chat line written while a session starts stays', async (t) => {
  const products = Array.from({ length: 60 }, (_, index) => `p${index}`);
  const { folderOf, call } = await studioWith(t, products);
  const asked = { kind: 'questions', id: 'q', set: { questions: [{ id: 'ton', text: 'Ton?', options: [] }] } };
  for (const [index, productId] of products.entries()) {
    writeChatLog(chatLogPathOf(folderOf(productId)), [asked]);
    const sent = call('chat:send', productId, { text: 'Hallo.' });
    const from = performance.now() + index / 5;
    while (performance.now() < from) await setImmediate();
    await Promise.all([sent, call('chat:next-page', productId, { answers: { ton: ['ruhig'] } })]);
    const log = await readChatLog(chatLogPathOf(folderOf(productId)));

    assert.ok(
      log.length === 2 && log.some(({ answered }) => answered),
      `the chat of ${productId}: ${JSON.stringify(log)}`,
    );
  }
});

test('a write of one product does not wait for another product', async (t) => {
  const { folderOf, call } = await studioWith(t, ['a', 'b']);
  const { serialized } = await import('./queue.mjs');
  await Promise.all(['a', 'b'].map((id) => withPrinciple(folderOf(id))));
  const held = Promise.withResolvers();
  const holding = serialized(folderOf('a'), () => held.promise);
  let isRemoved = false;
  const waiting = call('principle:remove', 'a', removed).then(() => (isRemoved = true));
  await call('principle:remove', 'b', removed);

  assert.equal(isRemoved, false);
  held.resolve();
  await Promise.all([holding, waiting]);
});
