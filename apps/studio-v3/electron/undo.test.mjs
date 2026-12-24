import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { adoptOption, dropSection, moveSection, undoChange } from './adopt.mjs';
import { LOOKS, writeLook } from './fixtures/picked-look.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';

const element = (id, html) => ({
  [`elements/${id}/${id}.json`]: JSON.stringify({ name: id, page: 'start', tag: 'section' }),
  [`elements/${id}/${id}.html`]: html,
  [`elements/${id}/${id}.css`]: ':host { display: block; }',
});

const productOf = ([first, second, third]) => ({
  'pages/start/page.json': JSON.stringify({ free: true, split: true, name: 'Startseite' }),
  'pages/start/page.html': [first, second, third]
    .map((id) => `<section studio-element-${id} data-section="${id}" data-name="${id}"></section>`)
    .join('\n'),
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  'pages/start/changes.json': JSON.stringify({ asked: [first] }),
  ...element(first, '<h1>Eins</h1>'),
  ...element(second, '<h2>Zwei</h2>'),
  ...element(third, '<h2>Drei</h2>'),
  [`pages/start/${first}-round-1/a.json`]: JSON.stringify({ name: 'A', why: 'Weil.' }),
  [`pages/start/${first}-round-1/a.html`]: `<section data-section="${first}" data-name="${first}"><h1>Neu</h1></section>`,
  [`pages/start/${first}-round-1/b.json`]: JSON.stringify({ name: 'B', why: 'Darum.' }),
  [`pages/start/${first}-round-1/b.html`]: `<section data-section="${first}" data-name="${first}"><h1>Anders</h1></section>`,
});

const PRODUCTS = {
  laden: ['angebot', 'regal', 'anfahrt'],
  leitstand: ['stoerungen', 'schichten', 'protokoll'],
};

const filesOf = async (folder) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(folder, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
        .filter((path) => path !== 'start/chat.json' && !path.startsWith('start/undo/'))
        .sort()
        .map(async (path) => [path, await readFile(join(folder, path), 'utf8')]),
    ),
  );

const folderOf = async (t, ids) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-undo-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFiles(folder, productOf(ids));
  await startStateOf(folder);

  return folder;
};

const changeOf = (id) => ({ id, text: `${id}.`, pageId: 'start' });
const undoIdIn = async (folder) => (await startStateOf(folder)).undoId;
const openRoundsIn = async (folder) => (await startStateOf(folder)).sectionRounds.map(({ section }) => section);

for (const [name, ids] of Object.entries(PRODUCTS)) {
  const [first, second, third] = ids;
  const pick = (folder, id) =>
    adoptOption(folder, { step: 'startseite', section: first, round: 1, id: 'a', change: changeOf(id) });

  test(`${name}: a pick, a move and a drop are taken back newest first, byte for byte`, async (t) => {
    const folder = await folderOf(t, ids);
    const states = [await filesOf(folder)];
    assert.equal(await undoIdIn(folder), null);
    assert.deepEqual(await openRoundsIn(folder), [first]);

    await pick(folder, 'gewaehlt');
    await startStateOf(folder);
    states.push(await filesOf(folder));
    assert.deepEqual(await openRoundsIn(folder), []);
    await moveSection(folder, first, 1, 'start', changeOf('verschoben'));
    await startStateOf(folder);
    states.push(await filesOf(folder));
    await dropSection(folder, third, 'start', changeOf('weg'));
    assert.equal(await undoIdIn(folder), 'weg');
    assert.equal(states.at(-1)[`elements/${third}/${third}.html`], '<h2>Drei</h2>');
    assert.ok(!(`elements/${third}/${third}.html` in (await filesOf(folder))));

    await assert.rejects(undoChange(folder, 'verschoben'), /nicht mehr die letzte/u);
    for (const id of ['weg', 'verschoben', 'gewaehlt']) {
      assert.equal(await undoIdIn(folder), id);
      assert.equal((await undoChange(folder, id)).text, `${id}.`);
      await startStateOf(folder);
      assert.deepEqual(await filesOf(folder), states.pop());
    }
    assert.equal(await undoIdIn(folder), null);
    assert.deepEqual(await openRoundsIn(folder), [first]);
  });

  test(`${name}: an undone new-section pick takes the section away and opens its round again`, async (t) => {
    const folder = await folderOf(t, ids);
    const round = `pages/start/new-sections-round-1`;
    await writeFiles(folder, {
      [`${round}/a.json`]: JSON.stringify({
        name: 'A',
        why: 'Weil.',
        section: { id: 'dazu', name: 'Dazu', after: second },
      }),
      [`${round}/a.html`]: '<section data-section="dazu" data-name="Dazu"><h2>Dazu</h2></section>',
    });
    const openNew = async () =>
      (await startStateOf(folder)).sectionRounds.filter(({ after }) => after).map(({ section }) => section);
    assert.deepEqual(await openNew(), ['new-sections']);
    const before = await filesOf(folder);
    await adoptOption(folder, {
      step: 'startseite',
      section: 'new-sections',
      round: 1,
      id: 'a',
      after: true,
      change: changeOf('neu'),
    });
    assert.ok('elements/dazu/dazu.html' in (await filesOf(folder)));
    assert.deepEqual(await openNew(), []);

    await undoChange(folder, 'neu');
    await startStateOf(folder);
    assert.deepEqual(await filesOf(folder), before);
    assert.deepEqual(await openNew(), ['new-sections']);
  });

  test(`${name}: an undone leave out brings the section back with its open round`, async (t) => {
    const folder = await folderOf(t, ids);
    const before = await filesOf(folder);
    await dropSection(folder, first, 'start', changeOf('weg'));
    await startStateOf(folder);
    assert.ok(!(`elements/${first}/${first}.html` in (await filesOf(folder))));
    assert.deepEqual(await openRoundsIn(folder), []);

    await undoChange(folder, 'weg');
    await startStateOf(folder);
    assert.deepEqual(await filesOf(folder), before);
    assert.deepEqual(await openRoundsIn(folder), [first]);
  });

  test(`${name}: a restarted Studio takes the change back, with what was written to the page since`, async (t) => {
    const folder = await folderOf(t, ids);
    const before = await filesOf(folder);
    await moveSection(folder, second, -1, 'start', changeOf('verschoben'));
    await writeFile(join(folder, `elements/${second}/${second}.html`), '<h2>Später</h2>');
    await writeFiles(folder, {
      'components/spaet/spaet.json': '{}',
      [`pages/start/${second}-round-1/a.html`]: '<p>Später gezeichnet</p>',
      'data/spaet.json': '{}',
    });
    await promisify(execFile)(process.execPath, [
      '--input-type=module',
      '-e',
      `const { undoChange } = await import(${JSON.stringify(new URL('./adopt.mjs', import.meta.url).href)}); await undoChange(${JSON.stringify(folder)}, 'verschoben');`,
    ]);
    assert.deepEqual(await filesOf(folder), {
      ...before,
      [`pages/start/${second}-round-1/a.html`]: '<p>Später gezeichnet</p>',
      'data/spaet.json': '{}',
    });
  });
}

for (const look of LOOKS) {
  const { name, piece } = look;
  test(`${name}: an undone component pick brings the old look and what a later split knows of it back`, async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-undo-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    await writeLook(folder, look);
    await startStateOf(folder);
    const before = await filesOf(folder);
    const record = `components/${piece}/${piece}.split.json`;
    const pick = { step: 'startseite', section: piece, component: true, round: 1, id: 'neu', pageId: 'start' };
    await adoptOption(folder, { ...pick, change: changeOf('neu') });
    const picked = await filesOf(folder);
    assert.ok(picked[record]);
    assert.notEqual(picked[record], before[record]);

    await undoChange(folder, 'neu');
    await startStateOf(folder);
    assert.deepEqual(await filesOf(folder), before);
  });
}

test('a change that changed nothing leaves the one before it as the newest', async (t) => {
  const folder = await folderOf(t, PRODUCTS.laden);
  await moveSection(folder, 'regal', -1, 'start', changeOf('verschoben'));
  await moveSection(folder, 'regal', -1, 'start', changeOf('am-rand')).catch(() => undefined);
  assert.equal(await undoIdIn(folder), 'verschoben');
});
