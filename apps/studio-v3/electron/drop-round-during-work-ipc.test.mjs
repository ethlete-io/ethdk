import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawing, KINDS, settledIn } from './fixtures/drop-round-studio.mjs';
import { CASE, until } from './fixtures/names-turn-studio.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';

const REFUSAL = /Die Runde ist noch in Arbeit|Der Agent ändert diese Stelle gerade/u;
const assertRefused = async (studio, at, round) => {
  const before = await settledIn(studio.folder);
  await assert.rejects(studio.drop(at, round), REFUSAL);
  assert.deepEqual(await settledIn(studio.folder), before, 'nothing is settled');
  assert.equal(studio.dropsNoted(), 0, 'the chat has no line of it');
};
const changedOf = (files) =>
  Object.fromEntries(
    Object.entries(files).map(([path, text]) => [
      path,
      path.endsWith('.html') ? text.replace(/<\/(h1|h2)>/u, ' neu</$1>') : text.replace(/("why": ?")/u, '$1Neu. '),
    ]),
  );

for (const { kind, at: place, page, roundsOf, first = 1, filesOf, prepare } of KINDS) {
  const at = typeof place === 'function' ? place(CASE) : place;
  const drops = async (studio) => {
    const open = () => roundsOf(CASE)(studio.shown()).map(({ number }) => number);
    await until(() => open().includes(first), 'the finished round');
    await studio.drop(at, first);
    await until(() => !open().includes(first), 'the dropped round');
    assert.equal(studio.dropsNoted(), 1);
  };

  test(`${kind}: a new round is not dropped while the agent draws it`, async (t) => {
    const files = filesOf(CASE, first);
    const studio = await drawing(t, CASE, { prepare: (folder) => prepare(folder, CASE), files });
    if (page && first > 1) await studio.call('page:show', { pageId: page });
    await studio.draw(page);
    await assertRefused(studio, at, first);
    await studio.finish();
    if (page) await studio.call('page:show', { pageId: page });
    await drops(studio);
  });

  test(`${kind}: an open round is not dropped while the agent changes it`, async (t) => {
    const files = filesOf(CASE, first);
    const studio = await drawing(t, CASE, {
      prepare: async (folder) => {
        await prepare(folder, CASE);
        await writeFiles(folder, files);
      },
      files: changedOf(files),
    });
    if (page) await studio.call('page:show', { pageId: page });
    await studio.draw(page);
    await assertRefused(studio, at, first);
    await studio.finish();
    await drops(studio);
  });
}
