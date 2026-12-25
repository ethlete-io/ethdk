import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { adoptOption, dropSection, moveSection, undoChange } from './adopt.mjs';
import { LOOKS, writeLook } from './fixtures/picked-look.mjs';
import { PICKS, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { replaceFiles } from './start-page-replace.mjs';
import { joinedUndoOf } from './undo.mjs';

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

  test(`${name}: a restarted Studio takes a move back, and what was written since stays`, async (t) => {
    const folder = await folderOf(t, ids);
    await writeFiles(folder, { 'data/liste.json': '{"rows":[]}' });
    const before = await filesOf(folder);
    await moveSection(folder, second, -1, 'start', changeOf('verschoben'));
    const since = {
      'data/liste.json': '{"rows":["von Hand"]}',
      'data/spaet.json': '{}',
      [`elements/${second}/${second}.html`]: '<h2>Später</h2>',
      'components/spaet/spaet.json': '{}',
      [`pages/start/${second}-round-1/a.html`]: '<p>Später gezeichnet</p>',
    };
    await writeFiles(folder, since);
    await promisify(execFile)(process.execPath, [
      '--input-type=module',
      '-e',
      `const { undoChange } = await import(${JSON.stringify(new URL('./adopt.mjs', import.meta.url).href)}); await undoChange(${JSON.stringify(folder)}, 'verschoben');`,
    ]);
    assert.deepEqual(await filesOf(folder), { ...before, ...since });
  });

  test(`${name}: a change whose file was written again is not taken back, not even in part`, async (t) => {
    const folder = await folderOf(t, ids);
    await pick(folder, 'gewaehlt');
    assert.equal(await undoIdIn(folder), 'gewaehlt');
    await writeFile(join(folder, `elements/${first}/${first}.html`), '<h1>Von Hand</h1>');
    const before = await filesOf(folder);
    assert.equal(await undoIdIn(folder), null);
    await assert.rejects(undoChange(folder, 'gewaehlt'), /geht nicht mehr zurück/u);
    assert.deepEqual(await filesOf(folder), before);
  });

  test(`${name}: a change is offered on its own page only`, async (t) => {
    const folder = await folderOf(t, ids);
    await moveSection(folder, second, -1, 'start', changeOf('verschoben'));
    assert.equal((await startStateOf(folder, { pageId: 'weitere' })).undoId, null);
    assert.equal((await startStateOf(folder, { pageId: 'start' })).undoId, 'verschoben');
  });

  test(`${name}: a component source Studio generates belongs to the change, one written by hand since does not`, async (t) => {
    const folder = await folderOf(t, ids);
    const round = 'pages/start/new-sections-round-1';
    const section = { id: 'dazu', name: 'Dazu', after: second };
    await writeFiles(folder, {
      [`${round}/a.json`]: JSON.stringify({ name: 'A', why: 'Weil.', section }),
      [`${round}/a.html`]: '<section data-section="dazu" data-name="Dazu"><h2>Dazu</h2></section>',
    });
    const taken = { step: 'startseite', section: 'new-sections', round: 1, id: 'a', after: true };
    await adoptOption(folder, { ...taken, change: changeOf('neu') });
    const source = Object.keys(await filesOf(folder)).find((path) => /^elements\/dazu\/.*\.component\.ts$/u.test(path));
    assert.ok(source);
    await startStateOf(folder);
    assert.equal(await undoIdIn(folder), 'neu');
    const text = await readFile(join(folder, source), 'utf8');
    await writeFile(join(folder, source), `${text}\nexport const vonHand = 1;\n`);
    assert.equal(await undoIdIn(folder), null);
  });

  test(`${name}: the names that follow a pick go with it, those after a later change stay`, async (t) => {
    const folder = await folderOf(t, ids);
    const before = await filesOf(folder);
    const label = join(folder, `elements/${first}/${first}.json`);
    const nameOf = (name) => JSON.stringify({ name, page: 'start', tag: 'section' });
    const naming = async (name) => {
      const write = { next: { [`elements/${first}/${first}.json`]: nameOf(name) }, remove: [] };
      const joined = await joinedUndoOf(folder, 'gewaehlt', write);
      await replaceFiles(folder, { ...write, next: { ...write.next, ...joined }, draws: false });
    };
    await pick(folder, 'gewaehlt');
    await naming('Benannt');
    assert.equal(await undoIdIn(folder), 'gewaehlt');
    await moveSection(folder, first, 1, 'start', changeOf('verschoben'));
    await naming('Spät benannt');
    await undoChange(folder, 'verschoben');
    assert.match(await readFile(label, 'utf8'), /Spät benannt/u);
    assert.equal(await undoIdIn(folder), null);
    await writeFile(label, nameOf('Benannt'));
    await undoChange(folder, 'gewaehlt');
    await startStateOf(folder);
    assert.deepEqual(await filesOf(folder), before);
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

const fixtureOf = async (name) => JSON.parse(await readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const LOGO = await readFile(new URL('./fixtures/logo-round-1-a.svg', import.meta.url), 'utf8');
const ICON = '<svg viewBox="0 0 24 24"><path d="M4 12h16" stroke="currentColor" fill="none"/></svg>';
const FOUNDATIONS = [
  { step: 'schrift', file: 'typography-round-1.json', of: 'pairings' },
  { step: 'abstaende', file: 'spacing-round-1.json', of: 'scales' },
  { step: 'icons', file: 'icons-round-1.json', of: 'sets' },
  { step: 'logo', file: 'logo-round-1.json', of: 'logos' },
];

const bytesOf = async (folder) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(folder, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
        .filter((path) => path !== 'start/chat.json' && !path.startsWith('start/undo/'))
        .sort()
        .map(async (path) => [path, await readFile(join(folder, path), 'base64')]),
    ),
  );

const logoFilesOf = async (round) =>
  Object.fromEntries(
    (await fixtureOf('logo-round-1.json')).logos.flatMap(({ id }) =>
      ['', '-small', ...(id === 'b' ? ['-inverse'] : [])].map((drawing) => [
        `start/logo-round-${round}-${id}${drawing}.svg`,
        LOGO.replace('width="2.5"', `width="${id.charCodeAt(0) - 90 + round}"`),
      ]),
    ),
  );

/** The product of `one` with its start page and the first option of every foundation step taken. */
const furnishedOf = async (t, one) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-undo-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeSectionPick(folder, one, { replaces: true });
  for (const { file } of FOUNDATIONS)
    await cp(new URL(`./fixtures/${file}`, import.meta.url), join(folder, 'start', file));
  await writeFiles(folder, await logoFilesOf(1));
  for (const { step, file, of } of FOUNDATIONS)
    await adoptOption(folder, { step, round: 1, id: (await fixtureOf(file))[of][0].id });
  await startStateOf(folder);

  return folder;
};

for (const one of PICKS) {
  const { name, section } = one;
  for (const { step, file, of } of FOUNDATIONS) {
    test(`${name}: a change of ${step} is taken back byte for byte and keeps the undo before it`, async (t) => {
      const folder = await furnishedOf(t, one);
      await moveSection(folder, section, -1, 'start', changeOf('verschoben')).catch(() =>
        moveSection(folder, section, 1, 'start', changeOf('verschoben')),
      );
      await writeFiles(folder, { [`start/${file.replace('1', '2')}`]: JSON.stringify(await fixtureOf(file)) });
      if (step === 'logo') await writeFiles(folder, await logoFilesOf(2));
      await startStateOf(folder);
      const before = await bytesOf(folder);
      const other = (await fixtureOf(file))[of][1].id;
      await adoptOption(folder, { step, round: 2, id: other, change: changeOf(step) });
      await startStateOf(folder);
      assert.notDeepEqual(await bytesOf(folder), before);
      assert.equal(await undoIdIn(folder), step);

      const since = { 'components/spaet/spaet.html': '<p>Später</p>' };
      await writeFiles(folder, since);
      await undoChange(folder, step);
      const { 'components/spaet/spaet.html': late, ...after } = await bytesOf(folder);
      assert.equal(Buffer.from(late, 'base64').toString(), since['components/spaet/spaet.html']);
      assert.deepEqual(after, before);
      assert.equal(await undoIdIn(folder), 'verschoben');
      await undoChange(folder, 'verschoben');
    });
  }

  test(`${name}: the first pick of a step has its own undo, and the undo of the change before it comes next`, async (t) => {
    const folder = await furnishedOf(t, one);
    await rm(join(folder, 'foundations/icons'), { recursive: true });
    const adopted = JSON.parse(await readFile(join(folder, 'start/adopted.json'), 'utf8'));
    delete adopted.icons;
    await writeFiles(folder, { 'start/adopted.json': JSON.stringify(adopted) });
    const type = await fixtureOf('typography-round-1.json');
    await writeFiles(folder, { 'start/typography-round-2.json': JSON.stringify(type) });
    await adoptOption(folder, { step: 'schrift', round: 2, id: type.pairings[1].id, change: changeOf('schrift') });
    const { sets } = await fixtureOf('icons-round-1.json');
    await adoptOption(folder, { step: 'icons', round: 1, id: sets[0].id, change: changeOf('erstes') });
    assert.equal(await undoIdIn(folder), 'erstes');
    await undoChange(folder, 'erstes');
    assert.equal((await startStateOf(folder)).icons, null);
    assert.equal(await undoIdIn(folder), 'schrift');
    await undoChange(folder, 'schrift');
    assert.deepEqual(JSON.parse(await readFile(join(folder, 'start/adopted.json'), 'utf8')), adopted);
  });

  test(`${name}: an icon the changed set brought in stays when later work shows it, the others go`, async (t) => {
    const folder = await furnishedOf(t, one);
    const { icons: names } = JSON.parse(await readFile(join(folder, 'foundations/icons/icons.json'), 'utf8'));
    const { sets } = await fixtureOf('icons-round-1.json');
    const drawn = { id: 'eigen', set: 'drawn', name: 'Eigen', style: 'Eigene Linie', why: 'Weil.' };
    await writeFiles(folder, {
      'start/icons-round-2.json': JSON.stringify({
        ...(await fixtureOf('icons-round-1.json')),
        sets: [sets[0], drawn],
      }),
      ...Object.fromEntries(
        [...names, 'zusatz', 'uebrig'].map((icon) => [`start/icons-round-2/eigen/${icon}.svg`, ICON]),
      ),
    });
    await adoptOption(folder, { step: 'icons', round: 2, id: 'eigen', change: changeOf('icons') });
    assert.ok((await startStateOf(folder)).iconSvgs.adopted.uebrig);
    await writeFiles(folder, { 'components/spaet/spaet.html': '<studio-icon name="zusatz"></studio-icon>' });
    await undoChange(folder, 'icons');
    const files = await readdir(join(folder, 'assets/icons'));
    assert.deepEqual([files.includes('zusatz.svg'), files.includes('uebrig.svg')], [true, false]);
  });
}
