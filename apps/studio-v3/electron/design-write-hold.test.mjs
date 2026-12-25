import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setImmediate as nextTurn, setTimeout as sleep } from 'node:timers/promises';
import { holdDesignWrites } from '../design-write-hold.mts';
import { useTextWriter } from './atomic-write.mjs';
import { finishReplaceFiles, replaceFiles } from './start-page-replace.mjs';

const watchOf = async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-write-hold-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const product = join(root, '.ethlete/design/produkt');
  await mkdir(join(product, 'start'), { recursive: true });
  const watcher = new EventEmitter();
  const [sent, replaced] = [[], []];
  for (const event of ['add', 'change', 'unlink'])
    watcher.on(event, (file) => sent.push(`${event} ${file.slice(product.length + 1)}`));
  holdDesignWrites(watcher, { replaced: async (file) => replaced.push(file.slice(product.length + 1)) });

  return {
    product,
    sent,
    replaced,
    journal: join(product, 'start/replacing.json'),
    emit: (event, file) => watcher.emit(event, join(product, file)),
    raw: (folder, name) => watcher.emit('raw', 'rename', name, { watchedPath: join(product, folder) }),
  };
};

test('a design change outside a replacing write goes on at once', async (t) => {
  const { sent, emit } = await watchOf(t);
  emit('change', 'pages/start/page.html');
  assert.deepEqual(sent, ['change pages/start/page.html']);
});

test('the changes of a replacing write go on together after it, sources first, a replaced template not at all', async (t) => {
  const { sent, replaced, journal, emit } = await watchOf(t);
  await writeFile(journal, '{}');
  emit('change', 'pages/start/page.html');
  emit('add', 'elements/neu/neu.html');
  emit('unlink', 'elements/alt/alt.component.ts');
  emit('change', 'elements/bleibt/bleibt.html');
  await sleep(300);
  assert.deepEqual(sent, []);
  emit('change', 'pages/start/page.component.ts');
  await rm(journal);
  await sleep(400);
  assert.deepEqual(replaced, ['pages/start/page.html']);
  assert.deepEqual(sent, [
    'unlink elements/alt/alt.component.ts',
    'change pages/start/page.component.ts',
    'add elements/neu/neu.html',
    'change elements/bleibt/bleibt.html',
  ]);
});

test('the changes of a write that ended before the server heard of it go on together', async (t) => {
  const { sent, replaced, raw, emit } = await watchOf(t);
  raw('start', 'replacing.json');
  emit('change', 'pages/start/page.html');
  await sleep(40);
  raw('start', 'replacing.json');
  assert.deepEqual(sent, []);
  emit('change', 'pages/start/page.component.ts');
  await sleep(400);
  assert.deepEqual(replaced, ['pages/start/page.html']);
  assert.deepEqual(sent, ['change pages/start/page.component.ts']);
});

test('the journal of a replacing write reaches no listener, the held files still do', async (t) => {
  const { sent, journal, emit } = await watchOf(t);
  await writeFile(journal, '{}');
  emit('add', 'start/replacing.json');
  emit('change', 'elements/bleibt/bleibt.html');
  emit('change', 'start/replacing.json');
  emit('change', 'elements/neu/neu.component.ts');
  await rm(journal);
  emit('unlink', 'start/replacing.json');
  await sleep(400);
  assert.deepEqual(sent, ['change elements/neu/neu.component.ts', 'change elements/bleibt/bleibt.html']);
});

test('a journal that comes and goes with no other change reaches no listener', async (t) => {
  const { sent, journal, emit } = await watchOf(t);
  await writeFile(journal, '{}');
  emit('add', 'start/replacing.json');
  await rm(journal);
  await sleep(300);
  emit('unlink', 'start/replacing.json');
  assert.deepEqual(sent, []);
});

test('files no frame draws from do not hold the changes of a finished write longer', async (t) => {
  const { sent, journal, emit } = await watchOf(t);
  const clock = clockOf(t);
  await writeFile(journal, '{}');
  emit('change', 'elements/neu/neu.html');
  await clock(20);
  await rm(journal);
  await clock(20);
  for (const file of ['start/chat.json', 'start/undo/1_x.json', 'elements/neu/neu.html.1.2.tmp']) {
    await clock(60);
    emit('change', file);
  }
  assert.ok(sent.includes('change elements/neu/neu.html'));
});

test('a change that comes just after a finished write still goes on with it', async (t) => {
  const { sent, journal, emit } = await watchOf(t);
  const clock = clockOf(t);
  await writeFile(journal, '{}');
  emit('change', 'elements/neu/neu.html');
  await clock(400);
  await rm(journal);
  await clock(20);
  await clock(60);
  emit('change', 'elements/neu/neu.component.ts');
  await clock(100);
  assert.deepEqual(sent, []);
  for (let i = 0; i < 4; i++) await clock(20);
  assert.equal(sent[0], 'change elements/neu/neu.component.ts');
});

test('a journal that never goes holds the canvas for five seconds only', async (t) => {
  const { sent, journal, emit } = await watchOf(t);
  await writeFile(journal, '{}');
  emit('change', 'elements/neu/neu.html');
  await sleep(5_300);
  assert.deepEqual(sent, ['change elements/neu/neu.html']);
});

const NEXT = { 'elements/neu/neu.html': '<p>neu</p>' };

const clockOf = (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });

  return async (ms) => {
    t.mock.timers.tick(ms);
    await nextTurn();
  };
};

/** Lets the write of the journal pass and stops the one of the first file after it until `goOn` or `fail`. */
const stoppedWriteOf = (t, write) => {
  const [reached, gate] = [Promise.withResolvers(), Promise.withResolvers()];
  const restore = useTextWriter(async (path, text) => {
    if (!path.includes('replacing.json')) {
      reached.resolve();
      await gate.promise;
    }
    await writeFile(path, text);
  });
  t.after(restore);
  const written = write();

  return {
    reached: Promise.race([reached.promise, written]),
    goOn: () => (gate.resolve(), written),
    fail: () => (gate.reject(new Error('Platte voll')), written),
  };
};

const leftoverOf = async (t, { product, journal }) => {
  const restore = useTextWriter(async (path, text) => {
    if (!path.includes('replacing.json')) throw new Error('Strom weg');
    await writeFile(path, text);
  });
  t.after(restore);
  await assert.rejects(replaceFiles(product, { next: NEXT, remove: [] }), /Strom weg/u);
  restore();

  return JSON.parse(await readFile(journal, 'utf8'));
};

for (const { name, prepare, write } of [
  {
    name: 'a write',
    prepare: () => undefined,
    write: ({ product }) => replaceFiles(product, { next: NEXT, remove: [] }),
  },
  {
    name: 'the completion of a stopped write',
    prepare: leftoverOf,
    write: ({ product }) => finishReplaceFiles(product),
  },
])
  test(`${name} that takes a minute hands on nothing before its end`, async (t) => {
    const watched = await watchOf(t);
    await prepare(t, watched);
    const pass = clockOf(t);
    const { reached, goOn } = stoppedWriteOf(t, () => write(watched));
    await reached;
    watched.emit('change', 'pages/start/page.html');
    for (let second = 0; second < 60; second++) await pass(1_000);
    assert.deepEqual(watched.sent, []);
    watched.emit('add', 'elements/neu/neu.html');
    await goOn();
    await pass(200);
    await pass(200);
    assert.deepEqual(watched.sent, ['change pages/start/page.html', 'add elements/neu/neu.html']);
  });

test('a write that fails lets the canvas go on', async (t) => {
  const { product, sent, emit } = await watchOf(t);
  const pass = clockOf(t);
  const { reached, fail } = stoppedWriteOf(t, () => replaceFiles(product, { next: NEXT, remove: [] }));
  await reached;
  emit('change', 'pages/start/page.html');
  await pass(6_000);
  assert.deepEqual(sent, []);
  await assert.rejects(fail(), /Platte voll/u);
  await pass(6_000);
  assert.deepEqual(sent, ['change pages/start/page.html']);
});

test('the journal of a Studio that ended lets the canvas go on', async (t) => {
  const watched = await watchOf(t);
  const left = await leftoverOf(t, watched);
  await writeFile(watched.journal, JSON.stringify({ ...left, writer: 2 ** 30 }));
  const pass = clockOf(t);
  watched.emit('change', 'pages/start/page.html');
  await pass(6_000);
  assert.deepEqual(watched.sent, ['change pages/start/page.html']);
});

test('the last changes of a write that ends just before its writer is checked go on with the others', async (t) => {
  const { product, sent, emit } = await watchOf(t);
  const pass = clockOf(t);
  const { reached, goOn } = stoppedWriteOf(t, () => replaceFiles(product, { next: NEXT, remove: [] }));
  await reached;
  emit('add', 'elements/neu/neu.html');
  await pass(4_960);
  await goOn();
  emit('change', 'pages/start/page.html');
  await pass(60);
  assert.deepEqual(sent, []);
  emit('change', 'pages/start/page.component.ts');
  await pass(200);
  assert.deepEqual(sent, ['change pages/start/page.component.ts', 'add elements/neu/neu.html']);
});
