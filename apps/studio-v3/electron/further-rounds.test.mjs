import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { adoptOption, dropSection } from './adopt.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { startStateOf } from './product-state.mjs';

const TEAM = '{ "free": true, "split": true, "name": "Team" }';
const element = (id, html, tag = 'section') => ({
  [`elements/${id}/${id}.json`]: JSON.stringify({ name: id, page: 'start', tag }),
  [`elements/${id}/${id}.html`]: html,
  [`elements/${id}/${id}.css`]: ':host { display: block; }',
});

const PAGES = [
  {
    name: 'shop',
    plain: 'leute',
    created: 'leute',
    placed: 'anfahrt',
    css: '.breit {\n  grid-column: 1 / -1;\n}',
    tag: '<section studio-element-leute class="breit" data-section="leute" data-name="Leute"></section>',
    files: {
      'pages/start/page.html': `<header studio-element-kopf data-section="kopf" data-shared data-name="Kopf"></header>
<main class="spalte"><section data-section="regal" data-name="Regal"><h1>Regal</h1></section></main>
<footer data-section="fuss" data-shared data-name="Fuss"><p>Fuss</p></footer>`,
      'pages/start/page.css': '.spalte { padding: 10px; }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...element('kopf', '<a data-page="start">Start</a><a data-page="team">Team</a>', 'header'),
      ...element('anfahrt', '<h2>Anfahrt</h2>'),
      'pages/team/page.json': TEAM,
      'pages/team/content.html': `<section class="breit" data-section="leute" data-name="Leute"><h1 id="oben">{{ zahl }} Leute</h1></section>
<section studio-element-anfahrt data-section="anfahrt" data-name="Anfahrt"></section>
`,
      'pages/team/content.css': '.breit { grid-column: 1 / -1; } #oben { color: teal; }',
      'pages/team/content.component.ts': 'export class Inhalt {\n  protected readonly zahl = 3;\n}\n',
    },
  },
  {
    name: 'club',
    plain: 'kader',
    created: 'team-kader',
    placed: 'trainer',
    tag: '<article studio-element-team-kader data-section="kader" data-name="Kader" (click)="offen.set(true)"></article>',
    files: {
      'pages/start/page.html': `<header data-section="kopf" data-shared data-name="Kopf"><b>Verein</b></header>
<section studio-element-kader data-section="kader-start" data-name="Kader"></section>
<nav data-section="leiste" data-shared data-name="Leiste" data-only="phone"><a data-page="team">Team</a></nav>`,
      'pages/start/page.css': 'body { margin: 0; }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...element('kader', '<h2>Kader der Startseite</h2>'),
      ...element('trainer', '<h2>Trainer</h2>'),
      'pages/team/page.json': TEAM,
      'pages/team/content.html': `<article data-section="kader" data-name="Kader" (click)="offen.set(true)"><h1>{{ offen() }}</h1></article>
<section studio-element-trainer data-section="trainer" data-name="Trainer"></section>
`,
      'pages/team/content.component.ts': 'export class Inhalt {\n  protected readonly offen = signal(false);\n}\n',
    },
  },
];

const openWith = async (t, files) => {
  const root = await mkdtemp(join(tmpdir(), 'further-rounds-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, 'produkt');
  await writeSplitPage(folder, files);
  await startStateOf(folder);

  return { folder, read: (path) => readFile(join(folder, path), 'utf8') };
};

const alternative = (dir, id, html, more = {}) => ({
  [`${dir}/${id}.json`]: JSON.stringify({ name: id, why: 'Weil.', recommended: id === 'a', ...more }),
  [`${dir}/${id}.html`]: html,
  [`${dir}/${id}.css`]: ':host { display: block; }',
});

const teamOf = async (folder) => {
  const state = await startStateOf(folder, { pageId: 'team' });
  assert.deepEqual([state.errors, state.page.component.error], [[], undefined]);

  return state;
};

for (const { name, files, plain, created, placed, tag, css } of PAGES) {
  test(`${name}: a replace round of a plain section is shown on its further page and its pick makes the element`, async (t) => {
    const dir = `pages/team/${plain}-round-1`;
    const { folder, read } = await openWith(t, files);
    await writeSplitPage(folder, {
      ...files,
      ...alternative(dir, 'a', '<h2>Eins</h2>', { replace: true }),
      ...alternative(dir, 'b', '<h2>{{ wort }}</h2>', { replace: true }),
      [`${dir}/b.component.ts`]: "export class Neu { protected readonly wort = 'Zwei'; }",
    });
    const start = await read('pages/start/page.html');
    const {
      sectionRounds: [round],
    } = await teamOf(folder);
    assert.deepEqual(
      round.alternatives.map(({ id, component }) => [id, component.error]),
      [
        ['a', undefined],
        ['b', undefined],
      ],
    );
    assert.ok((await read(`${dir}/b.page.html`)).includes(tag));

    await adoptOption(folder, { step: 'startseite', section: plain, round: 1, id: 'b', pageId: 'team' });
    const state = await teamOf(folder);
    assert.deepEqual(state.sectionRounds, []);
    assert.equal(await read(`elements/${created}/${created}.html`), '<h2>{{ wort }}</h2>');
    assert.deepEqual(JSON.parse(await read(`elements/${created}/${created}.json`)), {
      name: state.page.sections.find(({ id }) => id === plain).name,
      page: 'team',
      tag: /^<(\w+)/u.exec(tag)[1],
      replaced: true,
    });
    if (css) {
      assert.equal((await read('pages/team/content.css')).replace(/\s+/gu, ' ').trim(), css.replace(/\s+/gu, ' '));
      assert.ok(!(await read('pages/team/page.css')).includes('#oben'));
    }
    const content = await read('pages/team/content.html');
    assert.equal(content.split('\n')[0], tag);
    assert.equal(content.split('\n')[1], files['pages/team/content.html'].split('\n')[1]);
    assert.ok((await read('pages/team/page.html')).includes(tag));
    assert.equal(await read('pages/start/page.html'), start);
    assert.equal(JSON.parse(await read('pages/team/changes.json')).settledAt[plain], 1);
  });

  test(`${name}: a replace round of an element on a further page changes the element only`, async (t) => {
    const dir = `pages/team/${placed}-round-1`;
    const { folder, read } = await openWith(t, files);
    await writeSplitPage(folder, { ...files, ...alternative(dir, 'a', '<h2>Neu</h2>') });
    await teamOf(folder);
    await adoptOption(folder, { step: 'startseite', section: placed, round: 1, id: 'a', pageId: 'team' });
    assert.deepEqual((await teamOf(folder)).sectionRounds, []);
    assert.equal(await read(`elements/${placed}/${placed}.html`), '<h2>Neu</h2>');
    assert.equal(await read('pages/team/content.html'), files['pages/team/content.html']);
  });
}

for (const { name, files, plain, placed } of PAGES) {
  for (const [section, where] of [
    [plain, 'a plain section'],
    [placed, 'an element'],
  ]) {
    test(`${name}: a new section after ${where} of a further page is shown and picked there`, async (t) => {
      const dir = `pages/team/new-sections-round-1`;
      const its = { section: { id: 'dazu', name: 'Dazu', after: section } };
      const { folder, read } = await openWith(t, files);
      await writeSplitPage(folder, {
        ...files,
        ...alternative(dir, 'a', '<h2>Eins</h2>', its),
        ...alternative(dir, 'b', '<h2>Zwei</h2>', its),
      });
      const start = await read('pages/start/page.html');
      const before = await teamOf(folder);
      assert.deepEqual(
        before.sectionRounds.map(({ after, alternatives }) => [
          after,
          alternatives.map(({ component }) => component.error),
        ]),
        [[true, [undefined, undefined]]],
      );
      await adoptOption(folder, {
        step: 'startseite',
        section: 'new-sections',
        round: 1,
        id: 'b',
        after: true,
        pageId: 'team',
      });
      const now = await teamOf(folder);
      assert.deepEqual(now.sectionRounds, []);
      const ids = before.page.sections.map(({ id }) => id);
      assert.deepEqual(
        now.page.sections.map(({ id }) => id),
        ids.toSpliced(ids.indexOf(section) + 1, 0, 'dazu'),
      );
      assert.equal(await read('elements/dazu/dazu.html'), '<h2>Zwei</h2>');
      assert.equal(JSON.parse(await read('elements/dazu/dazu.json')).page, 'team');
      const tag = '\n<section studio-element-dazu data-section="dazu" data-name="Dazu"></section>';
      assert.equal((await read('pages/team/content.html')).replace(tag, ''), files['pages/team/content.html']);
      assert.equal(await read('pages/start/page.html'), start);
      assert.equal(JSON.parse(await read('pages/team/changes.json')).settledAt['new:dazu'], 1);
    });
  }
}

const writeFiles = async (folder, files) => {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }
};

const BARE = '<h1>Nur Text</h1>\n<p>Ohne Abschnitt</p>\n';

for (const { name, files } of PAGES) {
  const last = name === 'shop' ? 'fuss' : 'leiste';
  const content = files['pages/team/content.html'];
  const NEW = '<section studio-element-dazu data-section="dazu" data-name="Dazu"></section>';
  for (const [section, own, wanted] of [
    ['kopf', content, `${NEW}\n${content}`],
    [last, content, `${content.trimEnd()}\n${NEW}\n`],
    ['kopf', BARE, `${NEW}\n${BARE}`],
    [last, BARE, `${BARE.trimEnd()}\n${NEW}\n`],
  ]) {
    const kind = own === BARE ? 'a further page without an own section' : 'a further page';
    test(`${name}: a new section after the frame section ${section} of ${kind} is shown and picked on that page`, async (t) => {
      const dir = `pages/team/new-sections-round-1`;
      const its = { section: { id: 'dazu', name: 'Dazu', after: section } };
      const drawn = { ...files, 'pages/team/content.html': own };
      const { folder, read } = await openWith(t, drawn);
      await writeFiles(folder, {
        ...alternative(dir, 'a', '<h2>Eins</h2>', its),
        ...alternative(dir, 'b', '<h2>Zwei</h2>', its),
      });
      const start = await read('pages/start/page.html');
      const before = await teamOf(folder);
      assert.deepEqual(
        before.sectionRounds.map(({ after, alternatives }) => [
          after,
          alternatives.map(({ component }) => component.error),
        ]),
        [[true, [undefined, undefined]]],
      );
      assert.deepEqual((await startStateOf(folder, { pageId: 'start' })).sectionRounds, []);
      const shown = await read(`${dir}/b.page.html`);

      await adoptOption(folder, {
        step: 'startseite',
        section: 'new-sections',
        round: 1,
        id: 'b',
        after: true,
        pageId: 'team',
      });
      assert.deepEqual((await teamOf(folder)).sectionRounds, []);
      assert.equal(await read('pages/team/content.html'), wanted);
      assert.equal(await read('pages/team/page.html'), shown);
      assert.equal(await read('pages/start/page.html'), start);
      assert.equal(JSON.parse(await read('elements/dazu/dazu.json')).page, 'team');
    });
  }

  test(`${name}: a proposal of a further page keeps its place when the frame section it follows is left out on the start page`, async (t) => {
    for (const [section, isFirst] of [
      ['kopf', true],
      [last, false],
    ]) {
      const { folder } = await openWith(t, files);
      await writeFiles(
        folder,
        alternative('pages/team/new-sections-round-1', 'a', '<h2>Eins</h2>', {
          section: { id: 'dazu', name: 'Dazu', after: section },
        }),
      );
      await teamOf(folder);
      await dropSection(folder, section);
      assert.equal((await teamOf(folder)).sectionRounds.length, 1);
      const request = { step: 'startseite', section: 'new-sections', round: 1, id: 'a', after: true, pageId: 'team' };
      await adoptOption(folder, request);
      const own = (await teamOf(folder)).page.sections.map(({ id }) => id).filter((id) => !['kopf', last].includes(id));
      assert.equal(own.at(isFirst ? 0 : -1), 'dazu', section);
    }
  });

  test(`${name}: a round of the frame's header itself still belongs to the start page`, async (t) => {
    const { folder } = await openWith(t, files);
    const round = (page) => ({
      ...alternative(`pages/${page}/kopf-round-1`, 'a', '<b>Eins</b><a data-page="team">Team</a>'),
      ...alternative(`pages/${page}/kopf-round-1`, 'b', '<b>Zwei</b><a data-page="team">Team</a>'),
    });
    await writeFiles(folder, round('team'));
    const refused = await startStateOf(folder, { pageId: 'team' });
    assert.match(refused.errors.join(), /pages\/team\/kopf-round-1 ist ungültig/u);
    await rm(join(folder, 'pages/team/kopf-round-1'), { recursive: true });
    await writeFiles(folder, round('start'));
    assert.equal((await teamOf(folder)).sectionRounds.length, 1);
    await adoptOption(folder, { step: 'startseite', section: 'kopf', round: 1, id: 'b', pageId: 'team' });
    assert.deepEqual((await teamOf(folder)).sectionRounds, []);
  });
}

test('a new section at the frame stands outside the block that holds the own sections', async (t) => {
  const [{ files }] = PAGES;
  const drawn = {
    ...files,
    'pages/team/content.html':
      '<div class="breit">@for (wort of [1, 2]; track wort) {<section data-section="leute" data-name="Leute"><h1>Leute</h1></section>}</div>\n',
  };
  for (const [section, wanted] of [
    ['kopf', /^<div class="breit"><section studio-element-dazu [^>]*><\/section>\n@for/u],
    ['fuss', /<\/section>\}\n<section studio-element-dazu [^>]*><\/section><\/div>\n$/u],
  ]) {
    const { folder, read } = await openWith(t, drawn);
    await writeFiles(folder, {
      ...alternative(`pages/team/new-sections-round-1`, 'a', '<h2>Eins</h2>', {
        section: { id: 'dazu', name: 'Dazu', after: section },
      }),
    });
    await teamOf(folder);
    await adoptOption(folder, {
      step: 'startseite',
      section: 'new-sections',
      round: 1,
      id: 'a',
      after: true,
      pageId: 'team',
    });
    assert.match(await read('pages/team/content.html'), wanted);
  }
});

test('an alternative without a name the rest of the page reads from the plain section is refused', async (t) => {
  const [{ files }] = PAGES;
  const dir = 'pages/team/leute-round-1';
  const { folder, read } = await openWith(t, files);
  const content = `<section data-section="leute" #oben><input #feld id="feld"></section>
<section data-section="anfahrt"><label for="feld">{{ feld.value }} {{ oben.offsetHeight }}</label></section>`;
  await writeSplitPage(folder, {
    ...files,
    'pages/team/content.html': content,
    ...alternative(dir, 'a', '<h2>Eins</h2>'),
  });
  const {
    sectionRounds: [round],
  } = await startStateOf(folder, { pageId: 'team' });
  const [{ component }] = round.alternatives;
  assert.match(component.error, /liest "feld" aus diesem Abschnitt/u);
  assert.match(component.error, /liest "offsetHeight" von diesem Abschnitt/u);
  assert.match(component.error, /braucht id="feld"/u);
  await assert.rejects(
    adoptOption(folder, { step: 'startseite', section: 'leute', round: 1, id: 'a', pageId: 'team' }),
    /lässt sich nicht übernehmen/u,
  );
  assert.equal(await read('pages/team/content.html'), content);
  assert.equal(existsSync(join(folder, 'elements/leute')), false);
});

const squashed = (css) => css.replace(/\s+/gu, ' ').trim();

for (const { name, start, team, startCss, plain, kept, lateCss, late } of [
  {
    name: 'shop',
    start: '<section class="karte" data-section="regal" data-name="Regal"><h1>Regal</h1></section>',
    team: '<section class="karte" data-section="leute" data-name="Leute"><h1>Leute</h1></section>\n<section class="karte" data-section="anfahrt" data-name="Anfahrt"><p>Hafen</p></section>',
    startCss: '.karte { margin-top: 8px; background: gold; } .karte h1 { color: navy; }',
    plain: 'leute',
    kept: '.karte { margin-top: 8px; } .karte:not(:where([studio-element-leute])) { background: gold; }',
    lateCss: '.karte { padding: 9px; }',
    late: '.karte:not(:where([studio-element-leute])) { padding: 9px; }',
  },
  {
    name: 'club',
    start: '<article class="feld" data-section="spieltag" data-name="Spieltag"><h2>Spieltag</h2></article>',
    team: '<article class="feld" data-section="kader" data-name="Kader"><h2>Kader</h2></article>\n<section data-section="trainer" data-name="Trainer"><h2>Trainer</h2></section>',
    startCss: 'article { padding: 20px; } @media (max-width: 600px) { .feld { border: 1px solid; order: 2; } }',
    plain: 'kader',
    kept: '@media (max-width: 600px) { .feld { order: 2; } }',
    lateCss: 'article, h2 { color: teal; }',
    late: 'h2 { color: teal; }',
  },
])
  test(`${name}: a start page rule on a replaced plain section of a further page keeps only its place, also when page.css is written anew`, async (t) => {
    const dir = `pages/team/${plain}-round-1`;
    const files = {
      'pages/start/page.html': `<header data-section="kopf" data-shared data-name="Kopf"><b>Kopf</b></header>\n${start}`,
      'pages/start/page.css': startCss,
      'pages/start/page.component.ts': 'export class Seite {}',
      'pages/team/page.json': TEAM,
      'pages/team/content.html': team,
    };
    const { folder, read } = await openWith(t, files);
    const before = await read('pages/team/page.css');
    await writeFiles(folder, {
      ...alternative(dir, 'a', '<h2>Eins</h2>', { replace: true }),
      ...alternative(dir, 'b', '<h2>Zwei</h2>', { replace: true }),
    });
    await teamOf(folder);
    assert.equal(squashed(await read(`${dir}/b.page.css`)), kept);
    assert.equal(await read('pages/team/page.css'), before);

    await adoptOption(folder, { step: 'startseite', section: plain, round: 1, id: 'b', pageId: 'team' });
    await teamOf(folder);
    assert.equal(squashed(await read('pages/team/page.css')), kept);
    assert.equal(await read('pages/start/page.css'), startCss);

    await writeFiles(folder, { 'pages/start/page.css': `${startCss} ${lateCss}` });
    await teamOf(folder);
    assert.equal(squashed(await read('pages/team/page.css')), `${kept} ${late}`);
  });
