import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { PRODUCTS, writeSplitPage } from './fixtures/split-page.mjs';
import { startStateOf } from './product-state.mjs';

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
}
