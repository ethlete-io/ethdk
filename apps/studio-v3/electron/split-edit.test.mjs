import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { sectionToolsOf, shownSectionToolsOf } from '../src/app/explorer-tree.ts';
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
  const after = `pages/start/new-after-${section}-round-1`;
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
    assert.deepEqual([state.errors, state.refusals, state.sectionRounds], [[], [], []]);
    assert.equal(state.page.component.error, undefined);
    assert.deepEqual(JSON.parse(now['pages/start/changes.json']), { settledAt: { [section]: 1 }, asked: ['fuss'] });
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

  test(`${name}: a picked new section stands after the section it follows`, async (t) => {
    const its = { section: { id: 'dazu', name: 'Dazu & mehr' } };
    const product = await openWith(t, {
      ...alternative(after, 'a', '<h2>Dazu</h2>', its),
      ...alternative(after, 'b', '<h3>Dazu</h3>', its),
      ...alternative('pages/start/dazu-round-3', 'a', '<h3>Von früher</h3>'),
    });
    await pick(product, 'b', { after: true });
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
    assert.deepEqual([state.errors, state.refusals, state.sectionRounds], [[], [], []]);
    assert.equal(state.page.component.error, undefined);
    assert.equal(now['elements/dazu/dazu.html'], '<h3>Dazu</h3>');
    assert.deepEqual(JSON.parse(now['elements/dazu/dazu.json']), {
      name: 'Dazu & mehr',
      page: 'start',
      tag: 'section',
    });
    assert.match(now['pages/start/page.component.ts'], /elements\/dazu\/dazu\.component/u);
    assert.deepEqual(JSON.parse(now['pages/start/changes.json']).settledAt, { [`new:${section}`]: 1, dazu: 3 });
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
    assert.deepEqual(shownSectionToolsOf({ page: state.page, id: section, pageId: 'start' }), {
      up: true,
      down: false,
      drop: true,
    });
    assert.equal(shownSectionToolsOf({ page: state.page, id: section, pageId: 'kontakt' }).isFixed, true);
    await assert.rejects(moveSection(product, 'fuss', -1), /kann nicht weiter/u);
    await assert.rejects(
      moveSection(product, 'fuss', 1, 'kontakt'),
      /Auf dieser Seite lassen sich Abschnitte noch nicht/u,
    );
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
