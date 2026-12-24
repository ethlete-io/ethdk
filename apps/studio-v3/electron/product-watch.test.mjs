import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { productWatchOf } from './product-watch.mjs';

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
    watch.clear();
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
  assert.equal(emitted.filter((event) => event.type === 'error' && event.text === 'EACCES').length, 1);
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
  assert.deepEqual(watch.renamedSince('p', 0), { count: 0, parts: [] });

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
  assert.deepEqual(watch.renamedSince('p', 0), { count: 3, parts: chained });
  assert.deepEqual(watch.renamedSince('p', 1).parts, [
    ['components/b', 'components/c'],
    ['components/e', 'components/d'],
  ]);
  assert.deepEqual(watch.renamedSince('p', 3).parts, []);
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

    assert.deepEqual(log, [fails ? 'EACCES' : 'kopfleiste', 'announcement']);
  });
}

for (const direct of [true, false]) {
  test(`an open finding of a round ${direct ? 'Studio takes over by itself stays open' : 'the person picks from is released'} once no agent works`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
    const alternatives = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id, recommended: id === 'a' }));
    const state = {
      ...stateOfPage('start'),
      page: { name: 'Start', sections: [{ id: 'fuss' }] },
      sectionRounds: [{ section: 'fuss', number: 1, files: 5, direct, alternatives }],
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
      watch.clear();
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
