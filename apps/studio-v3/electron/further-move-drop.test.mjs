import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { sectionToolsOf } from '../src/app/explorer-tree.ts';
import { adoptOption, dropSection, moveSection } from './adopt.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { startStateOf } from './product-state.mjs';
import { droppedSectionOf } from './split-drop.mjs';
import { movedPageOf } from './split-edit.mjs';
import { sectionMovesOf } from './split-moves.mjs';

const TEAM = '{ "free": true, "split": true, "name": "Team" }';
const element = (id, html, tag = 'section') => ({
  [`elements/${id}/${id}.json`]: JSON.stringify({ name: id, page: 'start', tag }),
  [`elements/${id}/${id}.html`]: html,
  [`elements/${id}/${id}.css`]: ':host { display: block; }',
});

const PAGES = [
  {
    name: 'shop',
    first: 'leute',
    last: 'anfahrt',
    broken: /^Ohne „Anfahrt“ funktioniert das nicht mehr: eine Angabe in „Leute“ und ein Link in „Kopf“\.$/u,
    files: {
      'pages/start/page.html': `<header studio-element-kopf data-section="kopf" data-shared data-name="Kopf"></header>
<main class="spalte"><section data-section="regal" data-name="Regal"><h1>Regal</h1></section></main>
<footer data-section="fuss" data-shared data-name="Fuss"><p>Fuss</p></footer>`,
      'pages/start/page.css': '.spalte { padding: 10px; }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...element('kopf', '<a data-page="start">Start</a><a href="#karte">Karte</a>', 'header'),
      ...element('anfahrt', '<h2 id="karte">Anfahrt</h2>'),
      'pages/team/page.json': TEAM,
      'pages/team/content.html': `<div class="spalte"><section data-section="leute" data-name="Leute"><h1>{{ zahl }} Leute</h1><p>{{ weg.titel }}</p></section>
<section studio-element-anfahrt #weg data-section="anfahrt" data-name="Anfahrt"></section></div>
`,
      'pages/team/content.css': '.spalte { display: grid; grid-template-columns: 2fr 1fr; }',
      'pages/team/content.component.ts': 'export class Inhalt {\n  protected readonly zahl = 3;\n}\n',
    },
    css: /^(?!.*grid-template-columns)/su,
  },
  {
    name: 'club',
    first: 'kader',
    last: 'trainer',
    broken: /^$/u,
    files: {
      'pages/start/page.html': `<header data-section="kopf" data-shared data-name="Kopf"><b>Verein</b></header>
<section data-section="spieltag" data-name="Spieltag"><h1>Spieltag</h1></section>
<nav data-section="leiste" data-shared data-name="Leiste" data-only="phone"><a data-page="team">Team</a></nav>`,
      'pages/start/page.css': 'body { margin: 0; }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...element('trainer', '<h2>Trainer</h2>'),
      'pages/team/page.json': TEAM,
      'pages/team/content.html': `<section data-section="kader" data-name="Kader"><h1>Kader</h1></section>
<section studio-element-trainer data-section="trainer" data-name="Trainer"></section>
`,
    },
  },
];

const openWith = async (t, files) => {
  const root = await mkdtemp(join(tmpdir(), 'further-move-drop-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, 'produkt');
  await writeSplitPage(folder, files);
  const state = await startStateOf(folder, { pageId: 'team' });
  assert.deepEqual(state.errors, []);

  return { folder, read: (path) => readFile(join(folder, path), 'utf8') };
};

const orderIn = (html) => [...html.matchAll(/data-section="([^"]+)"/gu)].map(([, id]) => id);

for (const { name, files, first, last, broken, css } of PAGES) {
  test(`${name}: a move on a further page is a swap in its content.html`, async (t) => {
    const { folder } = await openWith(t, files);
    if (name === 'club') {
      assert.deepEqual(orderIn(movedPageOf(folder, { pageId: 'team', section: last, delta: -1 })), [last, first]);
      assert.deepEqual(sectionMovesOf(folder, 'team'), {
        [first]: { up: false, down: true },
        [last]: { up: true, down: false },
      });
    } else assert.equal(sectionMovesOf(folder, 'team')[last].up, false);
    assert.throws(() => movedPageOf(folder, { pageId: 'team', section: first, delta: -1 }), /kann nicht weiter/u);
    assert.throws(
      () => movedPageOf(folder, { pageId: 'team', section: 'kopf', delta: 1 }),
      /gibt es in pages\/team\/content\.html nicht/u,
    );
  });

  test(`${name}: a drop on a further page changes its content files and removes the unused element`, async (t) => {
    const { folder } = await openWith(t, files);
    const sections = [{ id: first }, { id: last }];
    const dropped = droppedSectionOf(folder, { pageId: 'team', section: last, sections });
    assert.deepEqual(orderIn(dropped.next['pages/team/content.html']), [first]);
    assert.deepEqual(dropped.remove, [`elements/${last}`]);
    assert.match(dropped.broken, broken);
    assert.deepEqual(
      Object.keys(dropped.next).filter((path) => !/^pages\/team\/(?:content\.|changes\.json$)/u.test(path)),
      [],
    );
    if (css) assert.match(dropped.next['pages/team/content.css'], css);
    assert.throws(
      () => droppedSectionOf(folder, { pageId: 'team', section: last, sections: [{ id: last }] }),
      /Der letzte Abschnitt bleibt/u,
    );
  });
}

test("a rule of the start page's css counts for a move on the further page", async (t) => {
  const [, { files, last }] = PAGES;
  const { folder } = await openWith(t, { ...files, 'pages/start/page.css': 'header+* { margin-top: 40px; }' });
  assert.equal(sectionMovesOf(folder, 'team')[last].up, false);
});

test('a dropped element that the start page still places keeps its folder', async (t) => {
  const [, { files, first, last }] = PAGES;
  const { folder } = await openWith(t, {
    ...files,
    'pages/start/page.html': files['pages/start/page.html'].replace(
      '<nav',
      '<section studio-element-trainer data-section="trainer" data-name="Trainer"></section>\n<nav',
    ),
  });
  const { remove } = droppedSectionOf(folder, {
    pageId: 'team',
    section: last,
    sections: [{ id: first }, { id: last }],
  });
  assert.deepEqual(remove, []);
});

for (const { name, files, first, last } of PAGES) {
  const content = files['pages/team/content.html'].replace(' #weg', '').replace('<p>{{ weg.titel }}</p>', '');
  const idsOn = async (folder, pageId) => {
    const { page, errors } = await startStateOf(folder, { pageId });
    assert.deepEqual([errors, page.component.error], [[], undefined]);

    return page.sections.map(({ id }) => id);
  };

  test(`${name}: a person moves and drops the own sections of a further page, never those of the frame`, async (t) => {
    const { folder, read } = await openWith(t, {
      ...files,
      'pages/team/content.html': content,
      'pages/start/changes.json': '{ "settledAt": {} }',
    });
    const start = await read('pages/start/page.html');
    const onStart = await idsOn(folder, 'start');
    const before = await idsOn(folder, 'team');

    await moveSection(folder, last, -1, 'team');
    assert.deepEqual(orderIn(await read('pages/team/content.html')), [last, first]);
    assert.deepEqual(
      await idsOn(folder, 'team'),
      before.map((id) => ({ [first]: last, [last]: first })[id] ?? id),
    );
    await moveSection(folder, last, 1, 'team');
    assert.equal(await read('pages/team/content.html'), content);

    for (const section of before.filter((id) => id !== first && id !== last)) {
      await assert.rejects(moveSection(folder, section, 1, 'team'), /gehört zum Rahmen aller Seiten/u);
      await assert.rejects(dropSection(folder, section, 'team'), /gehört zum Rahmen aller Seiten/u);
    }

    await dropSection(folder, last, 'team');
    assert.equal(existsSync(join(folder, 'elements', last)), false);
    assert.deepEqual(
      await idsOn(folder, 'team'),
      before.filter((id) => id !== last),
    );
    await assert.rejects(dropSection(folder, first, 'team'), /Der letzte Abschnitt bleibt/u);
    assert.equal(await read('pages/start/page.html'), start);
    assert.deepEqual(await idsOn(folder, 'start'), onStart);
  });
}

for (const { name, files, last } of PAGES) {
  test(`${name}: a change on a further page without its content.html names the missing file`, async (t) => {
    const { folder } = await openWith(t, files);
    await rm(join(folder, 'pages/team/content.html'));
    const missing = { message: 'pages/team/content.html fehlt' };
    const pick = { step: 'startseite', section: last, round: 1, id: 'a', pageId: 'team' };
    await assert.rejects(moveSection(folder, last, -1, 'team'), missing);
    await assert.rejects(dropSection(folder, last, 'team'), missing);
    await assert.rejects(adoptOption(folder, pick), missing);
    const { errors, page } = await startStateOf(folder, { pageId: 'team' });
    assert.match(errors.join(), /content\.html fehlt/u);
    assert.deepEqual(page.moves, {});
  });
}

test('an element dropped from the start page loses its folder although generated pages still place it', async (t) => {
  const [{ files }] = PAGES;
  const { folder, read } = await openWith(t, files);
  await mkdir(join(folder, 'pages/team/leute-round-1'));
  await writeFile(join(folder, 'pages/team/leute-round-1/a.page.html'), files['pages/start/page.html']);
  assert.match(await read('pages/team/page.html'), /studio-element-kopf/u);
  await dropSection(folder, 'kopf');
  assert.equal(existsSync(join(folder, 'elements/kopf')), false);
  await rm(join(folder, 'pages/team/leute-round-1'), { recursive: true });
  const { page, errors } = await startStateOf(folder, { pageId: 'team' });
  assert.deepEqual([errors, page.component.error], [[], undefined]);
});

for (const { name, files, first, last } of PAGES) {
  test(`${name}: the tree offers move and drop on the own sections of a further page only`, async (t) => {
    const { folder } = await openWith(t, {
      ...files,
      'pages/team/content.html': files['pages/team/content.html'].replace(' #weg', '').replace('{{ weg.titel }}', ''),
    });
    const { page } = await startStateOf(folder, { pageId: 'team' });
    assert.deepEqual(sectionToolsOf(page, first), { up: false, down: true, drop: true });
    assert.deepEqual(sectionToolsOf(page, last), { up: true, down: false, drop: true });
    for (const { id } of page.sections.filter((section) => section.id !== first && section.id !== last))
      assert.deepEqual(sectionToolsOf(page, id), { up: false, down: false, drop: false, isFixed: true });
    const start = (await startStateOf(folder)).page;
    assert.equal(sectionToolsOf(start, 'kopf').isFixed, undefined);
  });
}
