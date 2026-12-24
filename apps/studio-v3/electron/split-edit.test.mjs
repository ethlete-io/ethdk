import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { sectionToolsOf } from '../src/app/explorer-tree.ts';
import { adoptOption, moveSection } from './adopt.mjs';
import { PRODUCTS, writeSplitPage } from './fixtures/split-page.mjs';
import { startStateOf } from './product-state.mjs';
import { sectionMovesOf } from './split-moves.mjs';

const SECTIONS = { shop: 'regal', club: 'kalender' };
const HINT = "import { HINWEIS } from './hinweis';\nexport class Neu { protected readonly hinweis = HINWEIS; }";

const alternative = (dir, id, html, more = {}) => ({
  [`${dir}/${id}.json`]: JSON.stringify({ name: id.toUpperCase(), why: 'Weil.', recommended: id === 'a', ...more }),
  [`${dir}/${id}.html`]: html,
  [`${dir}/${id}.css`]: `:host { display: block; order: ${id === 'a' ? 1 : 2}; }`,
});

const textsUnder = async (folder) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(folder, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
        .map(async (path) => [path.slice(folder.length + 1), await readFile(path, 'utf8')]),
    ),
  );

for (const { name, files, split } of PRODUCTS) {
  const section = SECTIONS[name];
  const own = `pages/start/${section}-round-1`;
  const after = `pages/start/new-sections-round-1`;
  const placed = Object.keys(split)
    .find((path) => /^components\/.*\.html$/u.test(path))
    .split('/')[1];
  const openWith = async (t, round) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-split-edit-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    const second = {
      'pages/start/page.html': `${split['pages/start/page.html']}\n<footer studio-element-fuss data-section="fuss" data-name="Fuss"></footer>`,
      'elements/fuss/fuss.json': '{ "name": "Fuss", "page": "start", "tag": "footer" }',
      'elements/fuss/fuss.html': '<p>Ende</p>',
      'elements/fuss/fuss.css': '',
    };
    const asked = JSON.stringify({ asked: [section, 'fuss'] });
    await writeSplitPage(product, { ...files, ...split, ...second, 'pages/start/changes.json': asked, ...round });
    await startStateOf(product);

    return product;
  };
  const pick = (product, id, more) =>
    adoptOption(product, { step: 'startseite', section, round: 1, id, pageId: 'start', ...more });

  test(`${name}: a picked alternative becomes the files of the section, nothing else changes`, async (t) => {
    const html = `<h2>{{ hinweis }}</h2><div studio-component-${placed}></div>`;
    const product = await openWith(t, {
      ...alternative(own, 'a', '<h2>Anders</h2>'),
      ...alternative(own, 'b', html),
      [`${own}/b.component.ts`]: HINT,
      [`${own}/hinweis.ts`]: "export const HINWEIS = 'Frisch';\n",
    });
    const before = await textsUnder(product);
    await pick(product, 'b');
    const state = await startStateOf(product);
    const now = await textsUnder(product);

    const base = `elements/${section}/${section}`;
    assert.equal(now[`${base}.html`], html);
    assert.equal(now[`${base}.css`], ':host { display: block; order: 2; }');
    assert.match(now[`${base}.component.ts`], /protected readonly hinweis = HINWEIS;/u);
    assert.match(now[`${base}.component.ts`], new RegExp(`selector: 'section\\[studio-element-${section}\\]',`, 'u'));
    assert.match(now[`${base}.component.ts`], /from '\.\/hinweis';/u);
    assert.equal(now[`elements/${section}/hinweis.ts`], "export const HINWEIS = 'Frisch';\n");
    assert.deepEqual([state.errors, state.sectionRounds], [[], []]);
    assert.equal(state.page.component.error, undefined);
    assert.deepEqual(JSON.parse(now['pages/start/changes.json']), { settledAt: { [section]: 1 } });
    const changed = Object.keys(now).filter((path) => now[path] !== before[path]);
    assert.deepEqual(
      changed.sort(),
      [
        'pages/start/changes.json',
        `elements/${section}/hinweis.ts`,
        ...['component.ts', 'css', 'html'].map((ending) => `${base}.${ending}`),
      ].sort(),
    );
  });

  test(`${name}: a mark of the agent stays in the round and never reaches the picked section`, async (t) => {
    const whole = '<p #wort data-component="Wort">Da</p>';
    for (const drawn of [whole, `<div data-component="Titel"><b>Neu</b></div>${whole}`]) {
      const product = await openWith(t, alternative(own, 'a', drawn));
      await pick(product, 'a');
      const now = await textsUnder(product);
      assert.equal(now[`${own}/a.html`], drawn);
      const left = Object.keys(now).filter((path) => !path.startsWith(own) && now[path].includes('data-component'));
      assert.deepEqual(left, []);
      assert.match(now[`elements/${section}/${section}.html`], /<p #wort>Da<\/p>$/u);
    }
  });

  test(`${name}: a picked section whose loop reads a data set its class does not declare is split`, async (t) => {
    const card = '<li class="karte"><h3 class="titel">{{ one.titel }}</h3><p class="preis">{{ one.preis }}</p></li>';
    const product = await openWith(t, {
      'data/tages-liste.json': JSON.stringify({
        name: 'Tagesliste',
        fields: { titel: 'Titel', preis: 'Preis' },
        rows: [{ titel: 'Eins', preis: '1' }],
      }),
      ...alternative(
        own,
        'a',
        `<h2>Heute</h2><ul>@for (one of tagesListe(); track one.titel) {${card}}</ul><ul>@for (one of tagesListe(); track one.titel) {${card}}</ul>`,
      ),
      [`${own}/a.component.ts`]: 'export class Neu {}',
    });
    const before = Object.keys(await textsUnder(product));
    await pick(product, 'a');
    const state = await startStateOf(product);
    const added = Object.keys(await textsUnder(product)).filter((path) => !before.includes(path));

    assert.ok(
      added.some((path) => /^components\/.*\.html$/u.test(path)),
      added.join(', '),
    );
    assert.deepEqual([state.errors, state.page.component.error], [[], undefined]);
  });

  test(`${name}: a section whose tag gets a class and an input from the page still takes its components`, async (t) => {
    const card = '<li class="karte"><h3 class="titel">Eins</h3><p class="preis">1</p></li>';
    const page = split['pages/start/page.html'].replace(
      ` data-section="${section}"`,
      ` [class.abend]="1 > 0" [title]="'Heute'"$&`,
    );
    const product = await openWith(t, {
      'pages/start/page.html': page,
      ...alternative(own, 'a', `<h2>Heute</h2><ul>${card}${card}</ul>`),
      [`${own}/a.css`]: ':host(.abend) > h2 { letter-spacing: 7px; }',
      [`${own}/a.component.ts`]: 'export class Neu {}',
    });
    const before = Object.keys(await textsUnder(product));
    await pick(product, 'a');
    const texts = await textsUnder(product);
    const added = Object.keys(texts).filter((path) => !before.includes(path));

    assert.ok(
      added.some((path) => /^components\/.*\.html$/u.test(path)),
      added.join(', '),
    );
    assert.ok(Object.values(texts).join('\n').includes('[class.abend]="1 > 0"'));
    assert.equal(Object.values(texts).join('\n').includes('studioHost'), false);
    const looks = Object.entries(texts).filter(([path]) => /^(?:elements|components)\//u.test(path));
    assert.ok(looks.some(([, text]) => text.includes('7px')));
    assert.deepEqual((await startStateOf(product)).errors, []);
  });

  test(`${name}: a picked new section stands after the section it follows`, async (t) => {
    const its = { section: { id: 'dazu', name: 'Dazu & mehr', after: section } };
    const product = await openWith(t, {
      ...alternative(after, 'a', '<h2>Dazu</h2>', its),
      ...alternative(after, 'b', '<h3>Dazu</h3>', its),
      ...alternative('pages/start/dazu-round-3', 'a', '<h3>Von früher</h3>'),
    });
    await pick(product, 'b', { section: 'new-sections', after: true });
    const state = await startStateOf(product);
    const now = await textsUnder(product);
    assert.deepEqual(
      state.page.sections.map((one) => [one.id, one.name]),
      [
        [section, state.page.sections[0].name],
        ['dazu', 'Dazu & mehr'],
        ['fuss', 'Fuss'],
      ],
    );
    assert.deepEqual([state.errors, state.sectionRounds], [[], []]);
    assert.equal(state.page.component.error, undefined);
    assert.equal(now['elements/dazu/dazu.html'], '<h3>Dazu</h3>');
    assert.deepEqual(JSON.parse(now['elements/dazu/dazu.json']), {
      name: 'Dazu & mehr',
      page: 'start',
      tag: 'section',
    });
    assert.match(now['pages/start/page.component.ts'], /elements\/dazu\/dazu\.component/u);
    assert.deepEqual(JSON.parse(now['pages/start/changes.json']).settledAt, { 'new:dazu': 1, dazu: 3 });
  });

  test(`${name}: an alternative the page cannot take is refused and no file changes`, async (t) => {
    const product = await openWith(t, {
      ...alternative(own, 'a', '<h2>Anders</h2>'),
      ...alternative(own, 'b', '<h2>{{ fehlt }}</h2>'),
      [`${own}/c.json`]: '{ kaputt',
      [`${own}/c.html`]: '<p>Da</p>',
      [`${own}/c.css`]: '',
    });
    const before = await textsUnder(product);
    await assert.rejects(pick(product, 'b'), /Alternative „B“ lässt sich nicht übernehmen: .*"fehlt"/u);
    await assert.rejects(pick(product, 'c'), /Alternative „c“ lässt sich nicht übernehmen: c\.json ist ungültig/u);
    assert.deepEqual(await textsUnder(product), before);
  });

  test(`${name}: a section moved up and back leaves page.html byte for byte as it was`, async (t) => {
    const product = await openWith(t, {});
    const before = await textsUnder(product);
    const toolsOf = async (id) => sectionToolsOf((await startStateOf(product)).page, id);
    assert.deepEqual(await toolsOf(section), { up: false, down: true, drop: true });
    await moveSection(product, 'fuss', -1);
    const state = await startStateOf(product);
    assert.deepEqual(
      state.page.sections.map(({ id }) => id),
      ['fuss', section],
    );
    assert.equal(state.page.component.error, undefined);
    assert.deepEqual(sectionToolsOf(state.page, section), { up: true, down: false, drop: true });
    await assert.rejects(moveSection(product, 'fuss', -1), /kann nicht weiter/u);
    await assert.rejects(moveSection(product, 'fuss', 1, 'kontakt'), /^Error: pages\/kontakt\/content\.html fehlt$/u);
    await assert.rejects(moveSection(product, 'fehlt', 1), /gibt es in pages\/start\/page\.html nicht/u);
    await moveSection(product, 'fuss', 1);
    await startStateOf(product);
    assert.deepEqual(await textsUnder(product), before);
  });
}

const PLACE = (id, more = '') =>
  `<section studio-element-${id} data-section="${id}" data-name="${id}"${more}></section>`;
const MOVES = [
  {
    what: 'text and an element between them stay',
    html: `${PLACE('a')}\n<!-- b -->\n<hr>\n${PLACE('b')}`,
    moves: true,
  },
  { what: 'a wrapper of both moves neither', html: `<main class="x">${PLACE('a')}${PLACE('b')}</main>`, moves: true },
  {
    what: 'a @let between them',
    html: `${PLACE('a', ' #eins')}@let x = eins.x();${PLACE('b', ' [y]="x"')}`,
    moves: false,
  },
  { what: 'one reads the other', html: `${PLACE('a', ' #eins')}${PLACE('b', ' [y]="eins.x()"')}`, moves: false },
  { what: 'different parents', html: `<main>${PLACE('a')}</main>${PLACE('b')}`, moves: false },
  { what: 'one in a block', html: `${PLACE('a')}@if (x) {${PLACE('b')}}`, moves: false },
  { what: 'both in a block', html: `@if (x) {${PLACE('a')}${PLACE('b')}}`, moves: true },
  {
    what: 'a rule for the next one',
    html: PLACE('a') + PLACE('b'),
    css: 'section + section { color: red; }',
    moves: false,
  },
  { what: 'a rule that matches the same', html: PLACE('a') + PLACE('b'), css: 'h1 + p { color: red; }', moves: true },
  {
    what: 'a nested rule for a bound class',
    html: PLACE('a', ' [class.offen]="x"') + PLACE('b'),
    css: '.offen { &:hover ~ section { color: red; } }',
    moves: false,
  },
  {
    what: 'a zebra rule',
    html: PLACE('a') + PLACE('b'),
    css: 'section:nth-child(2n + 1) { color: red; }',
    moves: true,
  },
  {
    what: 'a rule of an element for the one after it',
    html: PLACE('a') + PLACE('b'),
    own: ':host([data-name]) + section { color: red; }',
    moves: false,
  },
  {
    what: 'a utility that looks at the one before',
    html: PLACE('a', ' class="peer"') + PLACE('b', ' class="peer-hover:p-4"'),
    moves: false,
  },
];

for (const { what, html, css = '', own = '', moves } of MOVES) {
  test(`up and down of two sections, ${what}: ${moves ? 'offered' : 'not offered'}`, async (t) => {
    const product = await mkdtemp(join(tmpdir(), 'studio-split-moves-'));
    t.after(() => rm(product, { recursive: true, force: true }));
    await writeSplitPage(product, {
      'pages/start/page.html': html,
      'pages/start/page.css': css,
      'elements/a/a.html': '<p>A</p>',
      'elements/a/a.css': own,
      'elements/b/b.html': '<p>B</p>',
      'elements/b/b.css': '',
    });
    assert.deepEqual(sectionMovesOf(product, 'start'), {
      a: { up: false, down: moves },
      b: { up: moves, down: false },
    });
  });
}

for (const { name, section, html, css, next } of [
  {
    name: 'shop',
    section: 'regal',
    html: '<header data-section="kopf" data-name="Kopf"><h2>Kopf</h2></header>\n<main class="spalte"><section class="regal" data-section="regal" data-name="Regal"><h2>Regal</h2><p>Huila</p></section>\n<section data-section="hinweis" data-name="Hinweis"><h2>Hinweis</h2></section></main>',
    css: '.spalte { width: 900px; } .regal { margin-top: 8px; padding: 32px; } .regal p { color: gold; } h2 { color: navy; }',
    next: '.spalte { width: 900px; } .regal { margin-top: 8px; } h2 { color: navy; }',
  },
  {
    name: 'club',
    section: 'kader',
    html: '<article class="feld" data-section="spieltag" data-name="Spieltag"><p>Samstag</p></article>\n<article class="feld" data-section="kader" data-name="Kader"><p>Mika</p></article>\n<footer data-section="fuss" data-name="Fuss"><p>Hafen</p></footer>',
    css: '.feld { order: 2; background: gold; }',
    next: '.feld { order: 2; } .feld:not(:where([studio-element-kader])) { background: gold; }',
  },
])
  test(`${name}: a replaced plain section of the start page keeps its place and leaves the old look`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'plain-start-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, 'produkt');
    const dir = `pages/start/${section}-round-1`;
    await writeSplitPage(product, {
      'pages/start/page.html': html,
      'pages/start/page.css': css,
      'pages/start/page.component.ts': 'export class Seite {}',
      'pages/start/changes.json': JSON.stringify({ asked: [section] }),
      ...alternative(dir, 'a', '<h3>Eins</h3>'),
      ...alternative(dir, 'b', '<h3>Zwei</h3>'),
    });
    const squashed = (text) => text.replace(/\s+/gu, ' ').trim();
    const placed = html.replace(
      new RegExp(`<(\\w+)( [^>]*data-section="${section}"[^>]*>).*?</\\1>`, 'u'),
      `<$1 studio-element-${section}$2</$1>`,
    );
    const shown = await startStateOf(product);
    assert.deepEqual(shown.errors, []);
    const before = await textsUnder(product);
    assert.equal(before[`${dir}/b.page.html`], placed);
    assert.equal(squashed(before[`${dir}/b.page.css`]), next);

    await adoptOption(product, { step: 'startseite', section, round: 1, id: 'b', pageId: 'start' });
    const state = await startStateOf(product);
    const now = await textsUnder(product);
    assert.deepEqual([state.errors, state.sectionRounds], [[], []]);
    assert.equal(state.page.component.error, undefined);
    assert.deepEqual(
      state.page.sections.map(({ id }) => id),
      shown.page.sections.map(({ id }) => id),
    );
    assert.equal(now['pages/start/page.html'], placed);
    assert.equal(squashed(now['pages/start/page.css']), next);
    assert.equal(now[`elements/${section}/${section}.html`], '<h3>Zwei</h3>');
  });
