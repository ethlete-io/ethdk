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

  test(`${name}: a new-section round is read, a taken or missing name is an error line`, async (t) => {
    const after = `pages/start/new-after-${section}-round-1`;
    const { state } = await stateOf(t, {
      files,
      page: split,
      asked: [section],
      round: {
        ...alternative(after, 'a', '<h2>Dazu</h2>', { section: { id: 'dazu', name: 'Dazu' } }),
        ...alternative(after, 'b', '<h2>Dazu</h2>', { section: { id: section, name: 'Doppelt' } }),
        ...alternative(after, 'c', '<h2>Dazu</h2>', { section: { id: 'ohne-name' } }),
      },
    });
    assert.equal(state.errors.length, 2, state.errors.join('\n'));
    const [{ after: isNew, alternatives }] = state.sectionRounds;
    assert.equal(isNew, true);
    assert.deepEqual(
      alternatives.map((one) => [one.section, one.component.error]),
      [[{ id: 'dazu', name: 'Dazu' }, undefined]],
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
