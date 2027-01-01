import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawing, KINDS, SAID, settledIn } from './fixtures/drop-round-studio.mjs';
import { CASE, until } from './fixtures/names-turn-studio.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { productWritesSettled } from './queue.mjs';

const REFUSAL = /Die Runde ist noch in Arbeit|Der Agent ändert diese Stelle gerade/u;
const SHARED = { lagerleitstand: 'navigation', tischlerei: 'kopf' };
const kindOf = (name) => KINDS.find(({ kind }) => kind === name);
const atOf = ({ at }, one) => (typeof at === 'function' ? at(one) : at);
const changedOf = (files) =>
  Object.fromEntries(
    Object.entries(files).map(([path, text]) => [
      path,
      path.endsWith('.html') ? text.replace(/<\/(h1|h2)>/u, ' neu</$1>') : text.replace(/("why": ?")/u, '$1Neu. '),
    ]),
  );
const onPage = (files, page) =>
  Object.fromEntries(
    Object.entries(files).map(([path, text]) => [path.replace('pages/start/', `pages/${page}/`), text]),
  );
const openIn = (studio, roundsOf, one) => () => roundsOf(one)(studio.shown()).map(({ number }) => number);
const isOpen = (open, numbers) =>
  until(() => open().join() === numbers.join(), `open ${numbers}`).catch((error) => {
    throw new Error(`${error.message}, but ${open()}`);
  });
const assertRefused = async (studio, at, round) => {
  const before = await settledIn(studio.folder);
  await assert.rejects(studio.drop(at, round), REFUSAL);
  assert.deepEqual(await settledIn(studio.folder), before, 'nothing is settled');
  assert.equal(studio.dropsNoted(), 0, 'the chat has no line of it');
};

for (const { kind, at: place, page, roundsOf, first = 1, filesOf, prepare } of KINDS) {
  const at = atOf({ at: place }, CASE);
  const newer = first + 1;
  const withBoth = async (folder) => {
    await prepare(folder, CASE);
    await writeFiles(folder, { ...filesOf(CASE, first), ...filesOf(CASE, newer) });
  };

  test(`${kind}: a round is not dropped while the agent changes an older one`, async (t) => {
    const studio = await drawing(t, CASE, { prepare: withBoth, files: changedOf(filesOf(CASE, first)) });
    const open = openIn(studio, roundsOf, CASE);
    if (page) await studio.call('page:show', { pageId: page });
    await isOpen(open, [first, newer]);
    await studio.draw(page);
    await assertRefused(studio, at, newer);
    await studio.finish();
    await studio.drop(at, newer);
    await isOpen(open, []);
    assert.equal(studio.dropsNoted(), 1);
  });

  test(`${kind}: a second click on the drop changes nothing`, async (t) => {
    const studio = await drawing(t, CASE, { prepare: withBoth, files: filesOf(CASE, newer) });
    const open = openIn(studio, roundsOf, CASE);
    if (page) await studio.call('page:show', { pageId: page });
    await isOpen(open, [first, newer]);
    const click = () => studio.call('option:adopt', { ...at, round: newer, drop: true, text: SAID });
    const clicks = await Promise.allSettled([click(), click()]);
    await productWritesSettled();
    assert.deepEqual(
      clicks.map(({ status, reason }) => reason?.message ?? status),
      ['fulfilled', 'fulfilled'],
    );
    assert.equal(studio.dropsNoted(), 1);
    await isOpen(open, []);
    await studio.call('state:undo');
    await productWritesSettled();
    await isOpen(open, [first, newer]);
  });
}

test('a page round is not dropped while Studio looks at a changed older one', async (t) => {
  const { roundsOf, filesOf, prepare, first, at } = kindOf('start page');
  const looked = Promise.withResolvers();
  let isLooking = false;
  const renderCheck = () => {
    isLooking = true;

    return looked.promise;
  };
  const studio = await drawing(
    t,
    { ...CASE, more: { layoutFanOut: { renderCheck } } },
    {
      prepare: async (folder) => {
        await prepare(folder, CASE);
        await writeFiles(folder, { ...filesOf(CASE, first), ...filesOf(CASE, first + 1) });
      },
      files: changedOf(filesOf(CASE, first)),
    },
  );
  studio.beforeEnd(() => looked.resolve({ findings: [], shots: [] }));
  await isOpen(openIn(studio, roundsOf, CASE), [first, first + 1]);
  await studio.draw();
  await studio.open('go');
  await until(() => isLooking, 'the look');
  await productWritesSettled();
  await assertRefused(studio, at, first + 1);
});

test('a round of new sections is dropped while the agent changes an older one of another page', async (t) => {
  const further = kindOf('further page picked before');
  const { roundsOf, filesOf, at } = kindOf('new section');
  const studio = await drawing(t, CASE, {
    prepare: async (folder) => {
      await further.prepare(folder, CASE);
      const onTeam = onPage(filesOf({ ...CASE, section: 'team' }, 2), 'team');
      await writeFiles(folder, { ...filesOf(CASE, 1), ...onTeam });
    },
    files: changedOf(filesOf(CASE, 1)),
  });
  const open = openIn(studio, roundsOf, CASE);
  await studio.call('page:show', { pageId: 'team' });
  await isOpen(open, [2]);
  await studio.draw();
  await studio.drop({ ...at, pageId: 'team' }, 2);
  await isOpen(open, []);
  assert.equal(studio.dropsNoted(), 1);
});

test('a round of a shared section is dropped from a further page once, and not during work on an older one', async (t) => {
  const further = kindOf('further page picked before');
  const { roundsOf, filesOf, at } = kindOf('section');
  const shared = { ...CASE, section: SHARED[CASE.id] };
  const studio = await drawing(t, CASE, {
    prepare: async (folder) => {
      await further.prepare(folder, CASE);
      await writeFiles(folder, { ...filesOf(shared, 1), ...filesOf(shared, 2) });
    },
    files: changedOf(filesOf(shared, 1)),
  });
  const open = openIn(studio, roundsOf, shared);
  await studio.call('page:show', { pageId: 'team' });
  await isOpen(open, [1, 2]);
  await studio.draw();
  const fromTeam = { ...at(shared), pageId: 'team' };
  await assertRefused(studio, fromTeam, 2);
  await studio.finish();
  await studio.drop(fromTeam, 2);
  await studio.drop(fromTeam, 2);
  await isOpen(open, []);
  assert.equal(studio.dropsNoted(), 1);
});
