import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PRODUCTS, writeSplitPage } from './fixtures/split-page.mjs';
import { FREE_SECTION_REFUSAL } from './page.mjs';
import { startStateOf } from './product-state.mjs';
import { roundFindingsOf } from './round-check.mjs';

const SECTIONS = { shop: 'regal', club: 'kalender' };

const jsonOf = (name, more = {}) => JSON.stringify({ name, why: 'Weil.', ...more });

const alternative = (dir, id, html, more) => ({
  [`${dir}/${id}.json`]: jsonOf(id.toUpperCase(), more),
  [`${dir}/${id}.html`]: html,
  [`${dir}/${id}.css`]: ':host { display: block; }',
});

const stateOf = async (t, { files, page, asked = [], round }) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-split-round-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const product = join(root, '.ethlete', 'design', 'produkt-a');
  await writeSplitPage(product, {
    ...files,
    ...page,
    'pages/start/changes.json': JSON.stringify({ asked }),
    ...round,
  });

  return { product, state: await startStateOf(product) };
};

for (const { name, files, whole, split, image } of PRODUCTS) {
  const section = SECTIONS[name];
  const dir = `pages/start/${section}-round-1`;
  const placed = Object.keys(split).find((path) => /^components\/.*\.html$/u.test(path));
  const id = placed.split('/')[1];
  const round = {
    ...alternative(dir, 'a', `<h2>Neu</h2><div studio-component-${id}></div>`, { recommended: true }),
    ...alternative(
      dir,
      'b',
      '<h2>{{ fehlt }}</h2><studio-media kind="image" asset="nur-hier" purpose="Bild" aspect="4:3"></studio-media>',
    ),
  };

  test(`${name}: a section round of a split page is read, every alternative with its page component`, async (t) => {
    const { product, state } = await stateOf(t, { files, page: split, asked: [section], round });
    assert.deepEqual([state.errors, state.refusals], [[], []]);
    const [{ alternatives, ...read }] = state.sectionRounds;
    assert.deepEqual([read.section, read.number, read.files, read.after], [section, 1, 2, undefined]);
    assert.deepEqual(
      alternatives.map((one) => [one.id, one.section.name, one.free.html, one.component.file]),
      ['a', 'b'].map((one) => [
        one,
        state.page.sections[0].name,
        round[`${dir}/${one}.html`],
        join(product, dir, `${one}.page.component.ts`),
      ]),
    );
    assert.equal(alternatives[0].component.error, undefined);
    assert.ok(state.imageUrls && state.images.some((one) => one.id === image));
    const source = await readFile(join(product, dir, 'a.component.ts'), 'utf8');
    assert.match(source, new RegExp(`components/${id}/${id}\\.component`, 'u'));
  });

  test(`${name}: a name the class lacks is a finding of that alternative only`, async (t) => {
    const { state } = await stateOf(t, { files, page: split, asked: [section], round });
    const findings = roundFindingsOf({ state, knownEtVars: new Set() }).filter(({ rule }) => rule === 'design-refusal');
    assert.deepEqual(
      findings.map(({ variant, text }) => [variant, text]),
      [['B', `${dir}/b.html, Variante „B“: b.html: "fehlt" gibt es weder in der Klasse noch in der Vorlage`]],
    );
  });

  for (const [what, ids] of [
    ['the same section id', ['dazu', 'dazu']],
    ['different section ids', ['dazu-a', 'dazu-b']],
  ]) {
    test(`${name}: a new-section round holds every alternative with ${what}`, async (t) => {
      const after = `pages/start/new-after-${section}-round-1`;
      const { state } = await stateOf(t, {
        files,
        page: split,
        asked: [section],
        round: {
          ...alternative(after, 'a', '<h2>Dazu</h2>', { section: { id: ids[0], name: 'Dazu' }, recommended: true }),
          ...alternative(after, 'b', '<h3>Dazu</h3>', { section: { id: ids[1], name: 'Dazu' } }),
        },
      });
      assert.deepEqual([state.errors, state.refusals], [[], []]);
      const [{ after: isNew, alternatives }] = state.sectionRounds;
      assert.equal(isNew, true);
      assert.deepEqual(
        alternatives.map((one) => [one.id, one.section, one.component.error]),
        ['a', 'b'].map((id, at) => [id, { id: ids[at], name: 'Dazu' }, undefined]),
      );
    });
  }

  test(`${name}: an alternative that cannot be read stays in its round with its error`, async (t) => {
    const after = `pages/start/new-after-${section}-round-1`;
    const own = `pages/start/${section}-round-1`;
    const valid = { section: { id: 'dazu', name: 'Dazu' }, recommended: true };
    const { state } = await stateOf(t, {
      files,
      page: split,
      asked: [section],
      round: {
        ...alternative(after, 'a', '<h2>Dazu</h2>', valid),
        ...alternative(after, 'b', '<h2>Dazu</h2>', { section: { id: section, name: 'Doppelt' } }),
        ...alternative(after, 'c', '<h2>Dazu</h2>', { section: { id: 'ohne-name' } }),
        [`${own}/a.json`]: '{ kaputt',
        [`${own}/a.html`]: '<p>Da</p>',
        [`${own}/a.css`]: '',
        [`${own}/b.json`]: jsonOf('Ohne Vorlage'),
      },
    });
    assert.equal(state.errors.length, 5, state.errors.join('\n'));
    const shown = Object.fromEntries(
      state.sectionRounds.map((round) => [
        round.after ? 'new' : 'own',
        round.alternatives.map((one) => [one.id, one.name, one.component.error, one.unreadable]),
      ]),
    );
    const [[, , fine], [, taken, takenText], [, , unnamedText]] = shown.new;
    assert.deepEqual([fine, taken], [undefined, 'B']);
    assert.match(takenText, /^b\.json ist ungültig: Abschnitt ".+" gibt es auf der Seite schon$/u);
    assert.match(unnamedText, /^c\.json ist ungültig: .*Abschnitts-"name"$/u);
    assert.deepEqual(
      shown.new.map(([, , , unreadable]) => unreadable),
      [undefined, true, true],
    );
    assert.deepEqual(
      shown.own.map(([id, label]) => [id, label]),
      [
        ['a', 'a'],
        ['b', 'Ohne Vorlage'],
      ],
    );
    assert.match(shown.own[0][2], /^a\.json ist ungültig: /u);
    assert.equal(
      shown.own[1][2],
      'b.html ist ungültig: Die HTML-Datei fehlt oder ist leer\nb.css ist ungültig: Die CSS-Datei fehlt',
    );
  });

  test(`${name}: a section nobody named gets no round, an unsplit free page keeps its refusal`, async (t) => {
    const unasked = (await stateOf(t, { files, page: split, round })).state;
    assert.deepEqual(unasked.sectionRounds, []);
    assert.match(unasked.errors.join('\n'), /keinen Abschnitt genannt/u);
    const unsplit = (await stateOf(t, { files, page: whole, asked: [section], round })).state;
    assert.deepEqual([unsplit.sectionRounds, unsplit.refusals], [[], [FREE_SECTION_REFUSAL]]);
  });
}
