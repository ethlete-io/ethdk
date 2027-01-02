import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { renameSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { productWatchOf } from './product-watch.mjs';
import { serialized } from './queue.mjs';
import { syncShown } from './shown-copy.mjs';

const MAYBE_OUTDATED = 'Die Ansicht zeigt vielleicht nicht den neuesten Stand. Sie lädt mit der nächsten Änderung neu.';
const stateOfPage = (pageId) => ({ pageId, page: { name: pageId, sections: [] }, pages: [{ id: pageId }] });

test('a page the person shows stays shown when an update read before the switch lands after it', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
  const pending = [];
  let held = false;
  const stateOf = (_folder, { pageId }) => {
    const state = stateOfPage(pageId ?? 'sammlung');
    if (!held) return Promise.resolve(state);

    return new Promise((resolve) => pending.push({ pageId, release: () => resolve(state) }));
  };
  const emitted = [];
  const watch = productWatchOf({
    run: { project: root, generation: 0 },
    emit: (event) => emitted.push(event),
    productFolderOf: (productId) => join(root, productId),
    stateOf,
  });
  t.after(async () => {
    await watch.clear();
    await rm(root, { recursive: true, force: true });
  });
  await watch.watchProduct('chat', 'tomflix');
  assert.equal(watch.shownPageIdFor('chat', 'tomflix'), 'sammlung');

  held = true;
  const update = watch.emitStart('chat', 'tomflix');
  watch.showPage('chat', 'tomflix', 'start');
  const shown = watch.emitStart('chat', 'tomflix');
  assert.deepEqual(
    pending.map((call) => call.pageId),
    ['sammlung', 'start'],
  );
  pending[1].release();
  await shown;
  pending[0].release();
  await update;

  assert.equal(watch.shownPageIdFor('chat', 'tomflix'), 'start');
  assert.equal(emitted.filter((event) => event.type === 'start').at(-1).pageId, 'start');
});

test('clear resolves only once a held state read has ended, and that read fails nobody', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
  let held = false;
  let fail = null;
  const stateOf = () => {
    if (!held) return Promise.resolve(stateOfPage('start'));

    return new Promise((_resolve, reject) => (fail = reject));
  };
  const run = { project: root, generation: 0 };
  const emitted = [];
  const watch = productWatchOf({
    run,
    emit: (event) => emitted.push(event),
    productFolderOf: (productId) => join(root, productId),
    stateOf,
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  await watch.watchProduct('chat', 'tomflix');

  held = true;
  const read = watch.emitStart('chat', 'tomflix');
  run.generation++;
  let cleared = false;
  const clearing = Promise.resolve(watch.clear()).then(() => (cleared = true));
  await delay(20);
  assert.equal(cleared, false, 'clear() resolved while the read ran');
  fail(new Error('ENOENT'));
  await clearing;
  await read;
  assert.deepEqual(
    emitted.filter((event) => event.type === 'error'),
    [],
  );
});

test('a state read that fails while Studio runs shows as an error', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
  let broken = false;
  const emitted = [];
  const watch = productWatchOf({
    run: { project: root, generation: 0 },
    emit: (event) => emitted.push(event),
    productFolderOf: (productId) => join(root, productId),
    stateOf: () => (broken ? Promise.reject(new Error('EACCES')) : Promise.resolve(stateOfPage('start'))),
  });
  t.after(async () => {
    await watch.clear();
    await rm(root, { recursive: true, force: true });
  });
  await watch.watchProduct('chat', 'tomflix');

  broken = true;
  await assert.rejects(watch.emitStart('chat', 'tomflix'), /EACCES/);
  await watch.refresh('chat', 'tomflix');
  assert.equal(emitted.filter((event) => event.type === 'error' && event.text === MAYBE_OUTDATED).length, 1);
});

test('the parts renamed since a naming come once each, with the name they have now', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-v3-renamed-since-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  for (const id of ['c', 'd', 'x', 'y']) await mkdir(join(folder, 'components', id), { recursive: true });
  const watch = productWatchOf({
    run: { project: folder, generation: 1 },
    emit: () => undefined,
    productFolderOf: () => folder,
  });
  assert.deepEqual(watch.renamedSince('p', 0), { count: 0, parts: [], inside: [] });

  watch.renamed('p', { 'components/a': 'b', 'components/x': 'y', 'components/y': 'x', 'components/a.text2': 'titel' });
  watch.renamed('p', { 'components/b': 'c', 'components/gone': 'left', 'components/e': 'd' });
  watch.renamed('p', { 'components/c': 'z' });
  watch.renamed('p', {});
  const chained = [
    ['components/a', 'components/c'],
    ['components/x', 'components/y'],
    ['components/y', 'components/x'],
    ['components/e', 'components/d'],
  ];
  assert.deepEqual(watch.renamedSince('p', 0), {
    count: 3,
    parts: chained,
    inside: [['components/c', 'text2', 'titel']],
  });
  assert.deepEqual(watch.renamedSince('p', 1).parts, [
    ['components/b', 'components/c'],
    ['components/e', 'components/d'],
  ]);
  assert.deepEqual(watch.renamedSince('p', 3).parts, []);
  assert.deepEqual(watch.renamedSince('p', 1).inside, []);
});

test('the inputs and state words renamed since a naming come once each, at the place and with the name they have now', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-v3-renamed-inside-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  for (const id of ['c', 'e']) await mkdir(join(folder, 'components', id), { recursive: true });
  const watch = productWatchOf({
    run: { project: folder, generation: 1 },
    emit: () => undefined,
    productFolderOf: () => folder,
  });
  watch.renamed('p', {
    'components/a': 'b',
    'components/a.text': 'text2',
    'components/a.text2': 'text',
    'components/a.art': 'ton',
    'components/a.art.eins v. zwei': 'leise',
    'components/e.wert': 'zahl',
    'components/gone.text': 'titel',
  });
  watch.renamed('p', { 'components/b': 'c', 'components/b.ton.leise': 'ruhig', 'components/e.zahl': 'wert' });
  assert.deepEqual(watch.renamedSince('p', 0).inside, [
    ['components/c', 'text', 'text2'],
    ['components/c', 'text2', 'text'],
    ['components/c', 'art', 'ton'],
    ['components/c.ton', 'eins v. zwei', 'ruhig'],
  ]);
  assert.deepEqual(watch.renamedSince('p', 1).inside, [
    ['components/c.ton', 'leise', 'ruhig'],
    ['components/e', 'zahl', 'wert'],
  ]);
});

test('every later start event carries the namings, one that failed is taken back in its place', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
  const emitted = [];
  const watch = productWatchOf({
    run: { project: root, generation: 0 },
    emit: (event) => emitted.push(event),
    productFolderOf: (productId) => join(root, productId),
    stateOf: () => Promise.resolve(stateOfPage('start')),
  });
  t.after(async () => {
    await watch.clear();
    await rm(root, { recursive: true, force: true });
  });
  const renamesNow = async () => {
    await watch.emitStart('chat', 'laden');

    return emitted.filter((event) => event.type === 'start').at(-1).renames;
  };
  await watch.watchProduct('chat', 'laden');
  watch.renamed('laden', {});
  assert.equal(await renamesNow(), undefined);

  const first = { 'components/karte': 'angebot' };
  watch.renamed('laden', first);
  watch.renamed('anderes', { 'components/karte': 'fremd' });
  assert.deepEqual(await renamesNow(), [first]);

  const second = { 'components/angebot': 'tagesangebot' };
  watch.renamed('laden', second);
  assert.deepEqual(await renamesNow(), [first, second]);
  watch.renamed('laden', {});
  assert.deepEqual(await renamesNow(), [first, {}]);
});

for (const fails of [false, true]) {
  test(`a state read that a newer one overtakes ends only once the newer one ${fails ? 'failed' : 'is shown'}`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
    const pending = [];
    let held = false;
    let variants = ['kopfleiste', 'pille'];
    const stateOf = () => {
      const state = { ...stateOfPage('start'), variants };
      if (!held) return Promise.resolve(state);

      return new Promise((resolve, reject) => pending.push({ show: () => resolve(state), fail: reject }));
    };
    const log = [];
    const watch = productWatchOf({
      run: { project: root, generation: 0 },
      emit: ({ type, variants: shown, text }) => log.push(type === 'start' ? shown.join() : (text ?? type)),
      productFolderOf: (productId) => join(root, productId),
      stateOf,
    });
    t.after(async () => {
      for (const { show } of pending) show();
      await watch.clear();
      await rm(root, { recursive: true, force: true });
    });
    await watch.watchProduct('chat', 'tomflix');
    log.length = 0;

    held = true;
    variants = ['kopfleiste'];
    const announced = watch.refresh('chat', 'tomflix').then(() => log.push('announcement'));
    const newer = watch.refresh('chat', 'tomflix');
    pending[0].show();
    await delay(20);
    assert.deepEqual(log, [], 'the overtaken read ended before a state was shown');
    if (fails) pending[1].fail(new Error('EACCES'));
    else pending[1].show();
    await Promise.all([announced, newer]);

    assert.deepEqual(log, [fails ? MAYBE_OUTDATED : 'kopfleiste', 'announcement']);
  });
}

for (const direct of [true, false]) {
  test(`an open finding of a round ${direct ? 'Studio takes over by itself stays open' : 'the person picks from is released'} once no agent works`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
    const component = { refusals: ['ein Teil fehlt'] };
    const alternatives = [
      { id: 'a', name: 'a', recommended: false, free: { html: '<p>Eins</p>', css: '' }, component },
    ];
    const state = {
      ...stateOfPage('start'),
      page: { name: 'Start', sections: [{ id: 'fuss' }] },
      sectionRounds: [{ section: 'fuss', number: 1, direct, alternatives }],
    };
    let isWorkedOn = true;
    const watch = productWatchOf({
      run: { project: root, generation: 0 },
      emit: () => undefined,
      productFolderOf: (productId) => join(root, productId),
      stateOf: async () => state,
      isWorkedOn: () => isWorkedOn,
    });
    t.after(async () => {
      await watch.clear();
      await rm(root, { recursive: true, force: true });
    });
    await watch.watchProduct('chat', 'werkstatt');
    const { length } = watch.openRoundFindingsOf('werkstatt', state);
    assert.ok(length);

    isWorkedOn = false;
    await watch.emitStart('chat', 'werkstatt');
    assert.equal(watch.openRoundFindingsOf('werkstatt', state).length, direct ? length : 0);
  });
}

const watchedNote = async (t, { shownCopyOf = undefined, isWorkedOn = undefined } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
  const note = join(root, 'tomflix', 'start', 'note.txt');
  await mkdir(join(root, 'tomflix', 'start'), { recursive: true });
  await writeFile(note, 'alt');
  const pending = [];
  const reading = { held: false, count: 0 };
  const stateOf = async (folder) => {
    reading.count++;
    const state = { ...stateOfPage('start'), note: await readFile(join(folder, 'start', 'note.txt'), 'utf8') };
    if (reading.held) await new Promise((end, fail) => pending.push({ end, fail }));

    return state;
  };
  const shown = [];
  const watch = productWatchOf({
    run: { project: root, generation: 0 },
    emit: (event) => event.type === 'start' && shown.push(event.note),
    productFolderOf: (productId) => join(root, productId),
    shownCopyOf: shownCopyOf?.(root),
    isWorkedOn,
    stateOf,
  });
  t.after(async () => {
    reading.held = false;
    for (const { end } of pending) end();
    await watch.clear();
    await rm(root, { recursive: true, force: true });
  });
  await watch.watchProduct('chat', 'tomflix');
  await delay(400);
  reading.count = 0;

  return { watch, note, pending, reading, shown };
};
const REPORTED = 60;
const until = async (isTrue) => {
  for (let tries = 0; !isTrue() && tries < 200; tries++) await delay(10);
};

test('a change reported before a read starts is not read a second time', async (t) => {
  const { watch, note, reading, shown } = await watchedNote(t);

  await writeFile(note, 'neu');
  await delay(REPORTED);
  await watch.emitStart('chat', 'tomflix');
  await delay(400);

  assert.deepEqual(shown, ['alt', 'neu']);
  assert.equal(reading.count, 1);
});

const copyIn = (root) => () => ({ folder: join(root, 'shown', 'tomflix'), toProduct: (state) => state });

test('a change reported after a read starts but before it copies the product is not read a second time', async (t) => {
  const { watch, note, reading, shown } = await watchedNote(t, { shownCopyOf: copyIn, isWorkedOn: () => false });

  const read = watch.emitStart('chat', 'tomflix');
  writeFileSync(note, 'neu');
  await read;
  await delay(400);

  assert.deepEqual(shown, ['alt', 'neu']);
  assert.equal(reading.count, 1);
});

for (const shownCopyOf of [undefined, copyIn])
  test(`a file written while a state read ${shownCopyOf ? 'of the copy ' : ''}runs still reaches the window`, async (t) => {
    const { watch, note, pending, reading, shown } = await watchedNote(t, { shownCopyOf, isWorkedOn: () => false });

    await writeFile(note, 'neu');
    await delay(REPORTED);
    reading.held = true;
    const read = watch.emitStart('chat', 'tomflix');
    await until(() => pending.length === 1);
    await writeFile(note, 'neuer');
    await delay(REPORTED);
    reading.held = false;
    pending[0].end();
    await read;
    await until(() => shown.at(-1) === 'neuer');

    assert.equal(shown.at(-1), 'neuer');
  });

test('a state read that a write into the copy runs into never shows files of two states', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
  const [folder, copy] = [join(root, 'tomflix'), join(root, 'shown', 'tomflix')];
  const files = ['a.txt', 'b.txt'].map((name) => join('start', name));
  const write = (text) => Promise.all(files.map((path) => writeFile(join(folder, path), text)));
  await mkdir(join(folder, 'start'), { recursive: true });
  await write('alt');
  let landing = null;
  const shown = [];
  const watch = productWatchOf({
    run: { project: root, generation: 0 },
    emit: (event) => event.type === 'start' && shown.push(event.texts.join(' ')),
    productFolderOf: () => folder,
    shownCopyOf: () => ({ folder: copy, toProduct: (state) => state }),
    isWorkedOn: () => false,
    stateOf: async (from) => {
      const first = await readFile(join(from, files[0]), 'utf8');
      const land = landing;
      landing = null;
      await land?.();

      return { ...stateOfPage('start'), texts: [first, await readFile(join(from, files[1]), 'utf8')] };
    },
  });
  t.after(async () => {
    await watch.clear();
    await rm(root, { recursive: true, force: true });
  });
  await watch.watchProduct('chat', 'tomflix');
  landing = async () => {
    await write('neu');
    await syncShown(folder, copy);
  };
  await watch.emitStart('chat', 'tomflix');
  await delay(400);

  assert.deepEqual(shown, ['alt alt', 'neu neu']);
});

test('a change whose read failed is read again', async (t) => {
  const { watch, note, pending, reading, shown } = await watchedNote(t);

  await writeFile(note, 'neu');
  await delay(REPORTED);
  reading.held = true;
  const read = watch.emitStart('chat', 'tomflix');
  await until(() => pending.length === 1);
  reading.held = false;
  pending[0].fail(new Error('EACCES'));
  await assert.rejects(read, /EACCES/u);
  await until(() => shown.at(-1) === 'neu');

  assert.equal(shown.at(-1), 'neu');
});

test('a read in one chat leaves a reported change due in the other', async (t) => {
  const { watch, note, reading } = await watchedNote(t);
  await watch.watchProduct('second', 'tomflix');
  await delay(400);
  reading.count = 0;

  await writeFile(note, 'neu');
  await delay(REPORTED);
  await watch.emitStart('chat', 'tomflix');
  await until(() => watch.shownState('second', join(note, '../..'))?.note === 'neu');

  assert.equal(watch.shownState('second', join(note, '../..')).note, 'neu');
  assert.equal(reading.count, 2);
});

test('a change whose read was overtaken by a failed one is read again', async (t) => {
  const { watch, note, pending, reading, shown } = await watchedNote(t);

  await writeFile(note, 'neu');
  await delay(REPORTED);
  reading.held = true;
  const first = watch.emitStart('chat', 'tomflix');
  await until(() => pending.length === 1);
  const second = watch.emitStart('chat', 'tomflix');
  await until(() => pending.length === 2);
  reading.held = false;
  pending[1].fail(new Error('EACCES'));
  await assert.rejects(second, /EACCES/u);
  pending[0].end();
  await first;
  await until(() => shown.at(-1) === 'neu');

  assert.equal(shown.at(-1), 'neu');
});

test('a state read of the copy leaves the generated class in the product, never during a replacement, and settles', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
  const folder = join(root, 'project', 'verein');
  const round = join(folder, 'pages', 'start', 'layouts-round-1');
  await mkdir(round, { recursive: true });
  await mkdir(join(folder, 'start'), { recursive: true });
  const journal = join(folder, 'start', 'replacing.json');
  let reads = 0;
  const watch = productWatchOf({
    run: { project: root, generation: 0 },
    emit: () => undefined,
    productFolderOf: () => folder,
    isWorkedOn: () => false,
    shownCopyOf: () => ({ folder: join(root, 'shown', 'verein'), toProduct: (state) => state }),
    stateOf: () => {
      reads += 1;

      return Promise.resolve(stateOfPage('start'));
    },
  });
  t.after(async () => {
    await watch.clear();
    await rm(root, { recursive: true, force: true });
  });
  const classOf = () => readFile(join(round, 'a.component.ts'), 'utf8').catch(() => null);
  await watch.watchProduct('chat', 'verein');
  await serialized(folder, () => writeFile(journal, JSON.stringify({ writer: process.pid })));
  await writeFile(join(round, 'a.json'), JSON.stringify({ name: 'A' }));
  await writeFile(join(round, 'a.html'), '<section data-section="kopf">Kopf</section>');
  await watch.emitStart('chat', 'verein');
  await serialized(folder, () => undefined);
  assert.equal(await classOf(), null);

  await rm(journal);
  for (let tries = 0; tries < 100 && !(await classOf()); tries += 1) await delay(50);
  assert.match(await classOf(), /export class /u);
  const copied = join(root, 'shown', 'verein', 'pages', 'start', 'layouts-round-1', 'a.component.ts');
  await delay(800);
  assert.equal(await readFile(copied, 'utf8'), await classOf());
  const settled = reads;
  await delay(800);
  assert.equal(reads, settled);
});

test('every replacement of a file by a rename reaches the shown copy, not only the first', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
  const [folder, copy] = [join(root, 'product'), join(root, 'shown', 'product')];
  const run = { project: root, generation: 0 };
  const watch = productWatchOf({
    run,
    emit: () => undefined,
    productFolderOf: () => folder,
    isWorkedOn: () => false,
    shownCopyOf: () => ({ folder: copy, toProduct: (state) => state }),
    stateOf: () => Promise.resolve(stateOfPage('start')),
  });
  t.after(async () => {
    run.generation++;
    await watch.clear();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(join(folder, 'pages/start'), { recursive: true });
  await writeFile(join(folder, 'pages/start/helper.ts'), 'null');
  await watch.watchProduct('chat', 'product');
  for (const text of ['one', 'two', 'three']) {
    writeFileSync(join(root, 'next'), text);
    renameSync(join(root, 'next'), join(folder, 'pages/start/helper.ts'));
    await delay(400);
    assert.equal(await readFile(join(copy, 'pages/start/helper.ts'), 'utf8'), text);
  }
});

test('a pasted picture has an address only once the window can load it from the copy, also while an agent works', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
  const [folder, copy] = ['product', 'copy'].map((name) => join(root, name, 'werkstatt'));
  const pasted = 'start/pictures/abstand.png';
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'start/note.txt'), 'alt');
  let isWorkedOn = false;
  let urls = null;
  const watch = productWatchOf({
    run: { project: root, generation: 0 },
    emit: (event) => event.type === 'start' && (urls = event.pastedUrls),
    productFolderOf: () => folder,
    shownCopyOf: () => ({ folder: copy, toProduct: (value) => value }),
    isWorkedOn: () => isWorkedOn,
    stateOf: async () => ({ ...stateOfPage('start') }),
  });
  t.after(async () => {
    await watch.clear();
    await rm(root, { recursive: true, force: true });
  });
  await watch.watchProduct('chat', 'werkstatt');
  isWorkedOn = true;
  await mkdir(join(folder, 'start/pictures'));
  await writeFile(join(folder, pasted), 'PNG');
  watch.windowOutdated('chat');
  await watch.emitStart('chat', 'werkstatt');
  assert.deepEqual(urls, {});
  isWorkedOn = false;
  await watch.emitStart('chat', 'werkstatt');
  assert.deepEqual(Object.keys(urls), [pasted]);
});

const openedPagesOf = async (t, options = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
  const reads = [];
  let isHeld = false;
  let title = 'before';
  const emitted = [];
  const watch = productWatchOf({
    run: { project: root, generation: 0 },
    emit: (event) => emitted.push(event),
    productFolderOf: (productId) => join(root, productId),
    isWorkedOn: () => false,
    shownCopyOf: options.shownCopyOf?.(root),
    stateOf: async (_folder, { onRead = () => undefined, ...asked }) => {
      const read = title;
      const stateFor = ({ pageId }) => ({ ...stateOfPage(pageId ?? 'start'), title: read });
      if (isHeld) await new Promise((resolve) => reads.push(resolve));
      onRead(stateFor);

      return stateFor(asked);
    },
  });
  t.after(async () => {
    for (const release of reads) release();
    await watch.clear();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(join(root, 'shop'));
  await watch.watchProduct('chat', 'shop');
  await watch.openPage('chat', 'shop', 'basket');
  await watch.openPage('chat', 'shop', 'start');
  const starts = () => emitted.filter(({ type }) => type === 'start').map((event) => `${event.pageId} ${event.title}`);

  return { root, watch, reads, starts, hold: () => (isHeld = true), retitle: (next) => (title = next) };
};

for (const [name, page] of [
  ['read before', 'basket'],
  ['never opened', 'stock'],
])
  test(`a page ${name} is shown without waiting for a read, which then corrects it`, async (t) => {
    const { watch, reads, starts, hold, retitle } = await openedPagesOf(t);
    const before = starts().length;
    hold();
    retitle('after');
    void watch.openPage('chat', 'shop', page);
    await delay(20);
    assert.equal(reads.length, 1);
    assert.deepEqual(starts().slice(before), [`${page} before`]);
    reads.shift()();
    await delay(20);
    assert.deepEqual(starts().slice(before), [`${page} before`, `${page} after`]);
  });

test('a page read before never shows what it was before a state told in between', async (t) => {
  const { watch, starts, retitle } = await openedPagesOf(t);
  retitle('after');
  await watch.emitStart('chat', 'shop');
  const before = starts().length;
  await watch.openPage('chat', 'shop', 'basket');
  await delay(20);
  assert.deepEqual(starts().slice(before), ['basket after']);
});

for (const [name, page] of [
  ['read before', 'basket'],
  ['never opened', 'stock'],
])
  test(`a page ${name} waits for the read of a file that changed since the last one`, async (t) => {
    const { root, watch, reads, starts, hold, retitle } = await openedPagesOf(t);
    hold();
    retitle('after');
    await writeFile(join(root, 'shop/note.json'), '{}');
    await delay(50);
    const before = starts().length;
    const shown = watch.openPage('chat', 'shop', page);
    await delay(20);
    assert.deepEqual(starts().slice(before), []);
    for (const release of reads) release();
    await shown;
    assert.deepEqual(starts().slice(before), [`${page} after`]);
  });

test('a read that takes over a change keeps its state for the next page, and a later change is still read', async (t) => {
  const { root, watch, reads, starts, hold, retitle } = await openedPagesOf(t, { shownCopyOf: copyIn });
  const note = join(root, 'shop/note.json');
  retitle('after');
  const read = watch.emitStart('chat', 'shop');
  writeFileSync(note, '{}');
  await read;
  await delay(400);
  hold();
  const before = starts().length;
  void watch.openPage('chat', 'shop', 'stock');
  await delay(20);
  assert.deepEqual(starts().slice(before), ['stock after']);

  retitle('newest');
  await writeFile(note, '[]');
  await delay(50);
  const shown = watch.openPage('chat', 'shop', 'basket');
  await delay(20);
  assert.deepEqual(starts().slice(before), ['stock after']);
  for (const release of reads) release();
  await shown;
  assert.equal(starts().at(-1), 'basket newest');
});
