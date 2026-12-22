import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption, markAsked } from './adopt.mjs';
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
      'pages/start/page.html': `<header studio-element-kopf data-section="kopf" data-name="Kopf"></header>
<main class="spalte"><section data-section="regal" data-name="Regal"><h1>Regal</h1></section></main>
<footer data-section="fuss" data-name="Fuss"><p>Fuss</p></footer>`,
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
      'pages/start/page.html': `<header data-section="kopf" data-name="Kopf"><b>Verein</b></header>
<section studio-element-kader data-section="kader-start" data-name="Kader"></section>
<nav data-section="leiste" data-name="Leiste" data-only="phone"><a data-page="team">Team</a></nav>`,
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

const openWith = async (t, files, asked) => {
  const root = await mkdtemp(join(tmpdir(), 'further-rounds-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, 'produkt');
  await writeSplitPage(folder, files);
  await startStateOf(folder);
  await markAsked(folder, 'team', asked);

  return { folder, read: (path) => readFile(join(folder, path), 'utf8') };
};

const alternative = (dir, id, html, more = {}) => ({
  [`${dir}/${id}.json`]: JSON.stringify({ name: id, why: 'Weil.', recommended: id === 'a', ...more }),
  [`${dir}/${id}.html`]: html,
  [`${dir}/${id}.css`]: ':host { display: block; }',
});

const teamOf = async (folder) => {
  const state = await startStateOf(folder, { pageId: 'team' });
  assert.deepEqual([state.errors, state.refusals, state.page.component.error], [[], [], undefined]);

  return state;
};

for (const { name, files, plain, created, placed, tag, css } of PAGES) {
  test(`${name}: a replace round of a plain section is shown on its further page and its pick makes the element`, async (t) => {
    const dir = `pages/team/${plain}-round-1`;
    const { folder, read } = await openWith(t, files, [plain]);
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
    const { folder, read } = await openWith(t, files, [placed]);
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
      const dir = `pages/team/new-after-${section}-round-1`;
      const its = { section: { id: 'dazu', name: 'Dazu' } };
      const { folder, read } = await openWith(t, files, [section]);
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
      await adoptOption(folder, { step: 'startseite', section, round: 1, id: 'b', after: true, pageId: 'team' });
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
      assert.equal(JSON.parse(await read('pages/team/changes.json')).settledAt[`new:${section}`], 1);
    });
  }
}

test('an alternative without a name the rest of the page reads from the plain section is refused', async (t) => {
  const [{ files }] = PAGES;
  const dir = 'pages/team/leute-round-1';
  const { folder, read } = await openWith(t, files, ['leute']);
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
