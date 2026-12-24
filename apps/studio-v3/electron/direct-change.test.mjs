import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptDirect, undoChange } from './adopt.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { roundFindingsOf, withRoundsInWorkOf } from './round-check.mjs';

const productOf = (id, alternatives) => ({
  'pages/start/page.json': JSON.stringify({ free: true, split: true, name: 'Startseite' }),
  'pages/start/page.html': `<section studio-element-${id} data-section="${id}" data-name="${id}"></section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  'pages/start/changes.json': JSON.stringify({ asked: [id] }),
  [`elements/${id}/${id}.json`]: JSON.stringify({ name: id, page: 'start', tag: 'section' }),
  [`elements/${id}/${id}.html`]: '<h1>Eins</h1><button>Los</button>',
  [`elements/${id}/${id}.css`]: ':host { display: block; }',
  ...Object.fromEntries(
    Object.entries(alternatives).flatMap(([key, { html = '<h1>Eins</h1>', ...meta }]) => [
      [`pages/start/${id}-round-1/${key}.json`, JSON.stringify({ name: 'Button entfernt', why: 'Weil.', ...meta })],
      ...(html ? [[`pages/start/${id}-round-1/${key}.html`, html]] : []),
    ]),
  ),
});

const folderOf = async (t, files) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-direct-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFiles(folder, files);
  await startStateOf(folder);

  return folder;
};

const filesOf = async (folder) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(folder, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
        .filter((path) => path !== 'start/chat.json' && !path.startsWith('start/undo/') && !path.includes('-round-'))
        .sort()
        .map(async (path) => [path, await readFile(join(folder, path), 'utf8')]),
    ),
  );

const sizesOf = (state) => roundFindingsOf({ state }).filter(({ rule }) => rule === 'round-size');
const DIRECT = { a: { direct: true } };

for (const id of ['angebot', 'stoerungen']) {
  const change = { id: 'eins', text: `${id}: Button entfernt.`, pageId: 'start', pick: true };

  test(`${id}: a direct change goes into the page and its undo brings every file back, without its round`, async (t) => {
    const folder = await folderOf(t, productOf(id, DIRECT));
    const before = await filesOf(folder);
    const state = await startStateOf(folder);
    const [round] = state.sectionRounds;
    assert.deepEqual(roundFindingsOf({ state }), []);
    assert.deepEqual(state.directPages, ['start']);

    const { picked } = await adoptDirect(folder, { pageId: 'start', round, change, isOpen: false });
    assert.ok(picked.written.includes(`elements/${id}/${id}.html`));
    assert.equal(await readFile(join(folder, `elements/${id}/${id}.html`), 'utf8'), '<h1>Eins</h1>');
    assert.deepEqual((await startStateOf(folder)).directPages, []);

    assert.equal((await undoChange(folder, 'eins')).text, change.text);
    const after = await startStateOf(folder);
    assert.deepEqual(await filesOf(folder), before);
    assert.deepEqual(after.sectionRounds, [], 'the change would be taken over again');
  });

  test(`${id}: a direct change with open checks, a missing file or two results leaves the page as it was`, async (t) => {
    const broken = [
      [DIRECT, true],
      [{ a: { direct: true, html: '' } }, false],
      [{ a: { direct: true }, b: { direct: true } }, false],
    ];
    for (const [alternatives, isOpen] of broken) {
      const folder = await folderOf(t, productOf(id, alternatives));
      const before = await filesOf(folder);
      const [round] = (await startStateOf(folder)).sectionRounds;
      assert.equal(await adoptDirect(folder, { pageId: 'start', round, change, isOpen }), null);
      const after = await startStateOf(folder);
      assert.deepEqual(await filesOf(folder), before);
      assert.deepEqual([after.sectionRounds, after.undoId], [[], null]);
    }
  });
}

test('a round to pick from may hold one to three alternatives, a direct one exactly one', async (t) => {
  const open = (count, more = {}) =>
    Object.fromEntries(['a', 'b', 'c', 'd'].slice(0, count).map((key, at) => [key, { recommended: !at, ...more }]));
  const refused = async (alternatives) =>
    sizesOf(await startStateOf(await folderOf(t, productOf('angebot', alternatives)))).length;
  assert.deepEqual(await Promise.all([1, 2, 3, 4].map((count) => refused(open(count)))), [0, 0, 0, 1]);
  assert.deepEqual(await Promise.all([1, 4].map((count) => refused(open(count, { replace: true })))), [0, 0]);
  assert.deepEqual(await Promise.all([1, 2].map((count) => refused(open(count, { direct: true })))), [0, 1]);
});

test('a direct change shows as a placeholder, never as an alternative to pick', async (t) => {
  const state = await startStateOf(await folderOf(t, productOf('angebot', DIRECT)));
  const [{ alternatives }] = withRoundsInWorkOf(state, []).sectionRounds;
  assert.deepEqual(
    alternatives.map(({ inWork, drawing, page }) => ({ inWork, drawing, page })),
    [{ inWork: true, drawing: 'Wird gezeichnet', page: null }],
  );
});

test('an alternative names the one screen size it changes, any other word is refused', async (t) => {
  const roundWith = async (only) =>
    (await startStateOf(await folderOf(t, productOf('stoerungen', { a: { recommended: true, only } }))))
      .sectionRounds[0];
  for (const only of ['phone', 'desktop', undefined]) assert.equal((await roundWith(only)).alternatives[0].only, only);
  const [refused] = (await roundWith('tablet')).alternatives;
  assert.equal(refused.unreadable, true);
  assert.match(refused.component.error, /"only" ist "phone" oder "desktop"/u);
});
