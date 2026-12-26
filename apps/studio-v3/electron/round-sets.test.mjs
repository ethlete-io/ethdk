import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { boardGroupsOf } from '../src/app/explorer-tree.ts';
import { adoptDirect, adoptOption, pickRefusalOf } from './adopt.mjs';
import { dataReadsOf, dataSetIdsIn } from './data-loops.mjs';
import { keptIn } from './fixtures/kept-state.mjs';
import { PICKS, writeComponentPick, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { standingSplitOf, writeNames } from './split-names-write.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const setOf = (...rows) => ({ name: 'Reihe', fields: { titel: 'Titel' }, rows: rows.map((titel) => ({ titel })) });
const listOf = (set, section = 'liste') =>
  `<section data-section="${section}" data-name="Liste"><h1>Liste</h1>@for (one of ${set}(); track one.titel) {<p>{{ one.titel }}</p>}</section>\n`;
const listedIn = ({ dataSets }) => boardGroupsOf({ dataSets }).flatMap(({ items }) => items.map(({ id }) => id));
const variantOf = (state, id, number = 1) =>
  state.layoutRounds.find((round) => round.number === number).variants.find((variant) => variant.id === id);
const ownRowsOf = (state, id, number) =>
  Object.fromEntries((variantOf(state, id, number).page.component.dataSets ?? []).map((set) => [set.id, set.rows]));

for (const product of ['tischlerei', 'lagerleitstand']) {
  const productIn = async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-round-sets-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const folder = join(dir, '.ethlete/design', product);
    await cp(join(PAGES, product), folder, { recursive: true });
    const write = async (path, text) => {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), typeof text === 'string' ? text : JSON.stringify(text));
    };
    const variant = async (round, id, { html, source, sets }) => {
      await write(`${round}/${id}.html`, html);
      await write(`${round}/${id}.css`, '');
      if (source) await write(`${round}/${id}.component.ts`, source);
      if (sets) await write(`${round}/data/${id}.json`, { sets });
      await write(`${round}/${id}.json`, {
        name: id,
        why: 'Weil.',
        recommended: id === 'a',
        page: { name: 'Weitere' },
      });
    };
    const stored = async () => (await readdir(join(folder, 'data')).catch(() => [])).sort();
    const setIn = async (id) => JSON.parse(await readFile(join(folder, 'data', `${id}.json`), 'utf8'));

    return { folder, write, variant, stored, setIn };
  };
  const START = 'pages/start/layouts-round-1';

  test(`${product}: two variants with one set id draw their own rows, the pick brings only the picked one's`, async (t) => {
    const { folder, variant, stored, setIn } = await productIn(t);
    await variant(START, 'a', { html: listOf('reihe'), sets: { reihe: setOf('Eins'), rest: setOf('Rest') } });
    await variant(START, 'b', { html: listOf('reihe'), sets: { reihe: setOf('Zwei') } });

    // The second read is the one after a restart: nothing but the files carries the rows.
    for (const state of [await startStateOf(folder), await startStateOf(folder)]) {
      assert.deepEqual(ownRowsOf(state, 'a').reihe, [{ titel: 'Eins' }]);
      assert.deepEqual(ownRowsOf(state, 'b').reihe, [{ titel: 'Zwei' }]);
      assert.equal(variantOf(state, 'a').page.component.error, undefined);
      assert.deepEqual(listedIn(state), []);
    }
    assert.deepEqual(await stored(), []);

    await adoptOption(folder, { step: 'startseite', round: 1, id: 'b' });
    assert.deepEqual(await stored(), ['reihe.json']);
    assert.deepEqual((await setIn('reihe')).rows, [{ titel: 'Zwei' }]);
    assert.deepEqual(listedIn(await startStateOf(folder)), ['reihe']);
  });

  test(`${product}: a set id the product holds with other content gets a free one, read there in html and class`, async (t) => {
    const { folder, write, variant, stored, setIn } = await productIn(t);
    await write('data/reihe.json', setOf('Alt'));
    await write('data/gleich.json', setOf('Gleich'));
    await variant(START, 'a', {
      html: `${listOf('reihe')}<section data-section="mehr" data-name="Mehr"><h2 title="{{ reihe().length }} &quot;hier&quot;">{{ zahl() }}</h2></section>\n${listOf('gleich', 'gleiche')}`,
      source: 'export class A {\n  protected zahl = computed(() => this.reihe().length);\n}\n',
      sets: { reihe: setOf('Neu'), gleich: setOf('Gleich') },
    });
    await variant(START, 'b', { html: listOf('reihe') });
    assert.deepEqual(ownRowsOf(await startStateOf(folder), 'a').reihe, [{ titel: 'Neu' }]);

    await adoptOption(folder, { step: 'startseite', round: 1, id: 'a' });
    assert.deepEqual(await stored(), ['gleich.json', 'reihe-2.json', 'reihe.json']);
    assert.deepEqual((await setIn('reihe')).rows, [{ titel: 'Alt' }]);
    assert.deepEqual((await setIn('reihe-2')).rows, [{ titel: 'Neu' }]);
    const picked = await startStateOf(folder);
    assert.deepEqual(listedIn(picked), ['gleich', 'reihe-2']);
    assert.equal(picked.page.component.error, undefined);
    assert.deepEqual(picked.errors, []);
  });

  test(`${product}: a later start page round keeps its sets, the pick leaves the set of the page before as it is`, async (t) => {
    const { folder, variant, stored, setIn } = await productIn(t);
    await variant(START, 'a', { html: listOf('reihe'), sets: { reihe: setOf('Alt') } });
    await variant(START, 'b', { html: listOf('reihe') });
    await adoptOption(folder, { step: 'startseite', round: 1, id: 'a' });

    const round = 'pages/start/layouts-round-2';
    await variant(round, 'a', { html: listOf('reihe'), sets: { reihe: setOf('Eins') } });
    await variant(round, 'b', { html: listOf('reihe'), sets: { reihe: setOf('Zwei'), rest: setOf('Rest') } });
    const open = await startStateOf(folder);
    assert.deepEqual(ownRowsOf(open, 'a', 2).reihe, [{ titel: 'Eins' }]);
    assert.deepEqual(ownRowsOf(open, 'b', 2).reihe, [{ titel: 'Zwei' }]);
    assert.deepEqual(await stored(), ['reihe.json']);
    assert.deepEqual((await setIn('reihe')).rows, [{ titel: 'Alt' }]);

    await adoptOption(folder, { step: 'startseite', round: 2, id: 'b' });
    assert.deepEqual(await stored(), ['reihe-2.json', 'reihe.json']);
    assert.deepEqual((await setIn('reihe')).rows, [{ titel: 'Alt' }]);
    assert.deepEqual((await setIn('reihe-2')).rows, [{ titel: 'Zwei' }]);
    const picked = await startStateOf(folder);
    assert.deepEqual(listedIn(picked), ['reihe-2']);
    assert.deepEqual(picked.errors, []);
  });

  test(`${product}: a further page brings its sets too, an id a shared part reads with other rows stays its own and gets a free one at the pick`, async (t) => {
    const { folder, variant, stored, setIn } = await productIn(t);
    await variant(START, 'a', {
      html: `<header data-shared data-section="kopf" data-name="Kopf">@for (one of reihe(); track one.titel) {<a href="#">{{ one.titel }}</a>}</header>\n<main>${listOf('reihe')}</main>\n`,
      sets: { reihe: setOf('Kopf') },
    });
    await variant(START, 'b', { html: listOf('reihe') });
    await adoptOption(folder, { step: 'startseite', round: 1, id: 'a' });

    const round = 'pages/weitere/layouts-round-1';
    await variant(round, 'a', { html: listOf('reihe', 'neu'), sets: { reihe: setOf('Eigen') } });
    await variant(round, 'b', { html: listOf('andere', 'neu'), sets: { andere: setOf('Eigen') } });
    const open = await startStateOf(folder, { pageId: 'weitere' });
    assert.equal(variantOf(open, 'a').page.component.error, undefined);
    assert.deepEqual(ownRowsOf(open, 'a').reihe, [{ titel: 'Eigen' }]);
    assert.equal(variantOf(open, 'b').page.component.error, undefined);
    assert.deepEqual(ownRowsOf(open, 'b').andere, [{ titel: 'Eigen' }]);
    assert.deepEqual(await stored(), ['reihe.json']);

    await adoptOption(folder, { step: 'startseite', round: 1, id: 'b', pageId: 'weitere' });
    assert.deepEqual(await stored(), ['andere.json', 'reihe.json']);
    assert.deepEqual((await setIn('andere')).rows, [{ titel: 'Eigen' }]);
    const picked = await startStateOf(folder, { pageId: 'weitere' });
    assert.deepEqual(listedIn(picked), ['andere', 'reihe']);
    assert.deepEqual(picked.errors, []);
  });

  test(`${product}: a loop over a missing set names the file of its round`, async (t) => {
    const { folder, variant } = await productIn(t);
    await variant(START, 'a', { html: listOf('fehlt') });
    await variant(START, 'b', { html: listOf('reihe'), sets: { reihe: setOf('Eins') } });
    const state = await startStateOf(folder);
    assert.match(
      variantOf(state, 'a').page.component.refusals.join('\n'),
      /pages\/start\/layouts-round-1\/data\/a\.json/u,
    );
    assert.deepEqual(dataSetIdsIn(folder, join(folder, START, 'b.html')), ['reihe']);
    assert.deepEqual(dataSetIdsIn(folder, join(folder, START, 'a.html')), []);
  });

  test(`${product}: a row named like the set that needs another id is refused before the pick`, async (t) => {
    const { folder, write, variant } = await productIn(t);
    await write('data/reihe.json', setOf('Alt'));
    const html = listOf('reihe').replaceAll('one', 'reihe');
    assert.equal(dataReadsOf(html, ['reihe']).loops.length, 1);
    await variant(START, 'a', { html, sets: { reihe: setOf('Neu') } });
    await variant(START, 'b', { html: listOf('reihe') });
    await startStateOf(folder);
    assert.match((await pickRefusalOf(folder, { round: 1, id: 'a' })) ?? '', /"reihe".*benenne/u);
  });
}

const rowsOf = (set) => `@for (one of ${set}(); track one.titel) {<p>{{ one.titel }}</p>}`;
const alternativeRowsOf = (state, key, id) => {
  const alternative = state.sectionRounds.flatMap(({ alternatives }) => alternatives).find((one) => one.id === key);

  return alternative?.component.dataSets?.find((set) => set.id === id)?.rows.map(({ titel }) => titel);
};

for (const one of PICKS) {
  const productIn = async (t, write) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-section-sets-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const folder = join(dir, '.ethlete/design', one.name);
    const written = await write(folder);
    const stored = async () => (await readdir(join(folder, 'data')).catch(() => [])).sort();
    const rowsIn = async (id) =>
      JSON.parse(await readFile(join(folder, 'data', `${id}.json`), 'utf8')).rows.map(({ titel }) => titel);

    return { folder, stored, rowsIn, ...written };
  };
  const take = (folder, request) =>
    adoptOption(folder, {
      step: 'startseite',
      round: 1,
      change: { id: 'wahl', text: 'Wahl', pageId: 'start' },
      ...request,
    });
  const proposalOf = (dir, key, set, rows) => ({
    [`${dir}/${key}.json`]: JSON.stringify({
      name: key,
      why: 'Weil.',
      section: { id: `neu-${key}`, name: `Neu ${key}`, after: one.section },
    }),
    [`${dir}/${key}.html`]: `<h2>Neu</h2>${rowsOf(set)}`,
    [`${dir}/data/${key}.json`]: JSON.stringify({ sets: { [set]: setOf(...rows), rest: setOf('Rest') } }),
  });

  test(`${one.name}: new sections keep their sets, each pick brings its own and the others stay pickable`, async (t) => {
    const { folder, stored, rowsIn, dir } = await productIn(t, (folder) => writeSectionPick(folder, one));
    await rm(join(folder, dir), { recursive: true });
    await writeFiles(folder, {
      ...proposalOf(dir, 'a', 'reihe', ['Eins']),
      ...proposalOf(dir, 'b', 'reihe', ['Zwei']),
    });
    const open = await startStateOf(folder);
    assert.deepEqual(
      ['a', 'b'].map((key) => alternativeRowsOf(open, key, 'reihe')),
      [['Eins'], ['Zwei']],
    );
    assert.deepEqual(await stored(), []);
    assert.deepEqual(listedIn(open), []);

    await take(folder, { section: 'new-sections', id: 'a', after: true });
    assert.deepEqual(await stored(), ['reihe-2.json']);
    assert.deepEqual(await rowsIn('reihe-2'), ['Eins']);
    const between = await startStateOf(folder);
    assert.deepEqual(between.errors, []);
    assert.deepEqual(listedIn(between), ['reihe-2']);
    assert.deepEqual(alternativeRowsOf(between, 'b', 'reihe'), ['Zwei']);
    const left = between.sectionRounds.flatMap(({ alternatives }) => alternatives).find(({ id }) => id === 'b');
    assert.equal(left.component.error, undefined);

    const back = await keptIn(t, folder);
    await take(folder, { section: 'new-sections', id: 'b', after: true, change: { id: 'zweite', text: 'Wahl' } });
    assert.deepEqual(await stored(), ['reihe-2.json', 'reihe-3.json']);
    assert.deepEqual(await rowsIn('reihe-3'), ['Zwei']);
    assert.deepEqual((await startStateOf(folder)).errors, []);

    await back();
    assert.deepEqual(await stored(), ['reihe-2.json']);
    assert.deepEqual(alternativeRowsOf(await startStateOf(folder), 'b', 'reihe'), ['Zwei']);
  });

  test(`${one.name}: a changed section brings the sets it reads, under a free id; a direct change and undo too`, async (t) => {
    const { folder, stored, rowsIn, dir } = await productIn(t, (folder) =>
      writeSectionPick(folder, one, { replaces: true }),
    );
    const own = {
      [`${dir}/fresh.html`]: `<h2>Ablauf</h2>${rowsOf('reihe')}<b>{{ zahl() }}</b>`,
      [`${dir}/fresh.component.ts`]:
        'export class Fresh {\n  protected zahl = computed(() => this.reihe().length);\n}\n',
      [`${dir}/data/fresh.json`]: JSON.stringify({ sets: { reihe: setOf('Neu'), rest: setOf('Rest') } }),
      [`${dir}/data/wide.json`]: JSON.stringify({ sets: { andere: setOf('Andere') } }),
    };
    await writeFiles(folder, { ...own, 'data/reihe.json': JSON.stringify(setOf('Alt')) });
    const open = await startStateOf(folder);
    assert.deepEqual(alternativeRowsOf(open, 'fresh', 'reihe'), ['Neu']);
    const page = await readFile(join(folder, 'pages/start/page.html'), 'utf8');

    const back = await keptIn(t, folder);
    const isTaken = await adoptDirect(folder, {
      pageId: 'start',
      round: { section: one.section, number: 1, alternatives: [{ id: 'fresh' }] },
      change: { id: 'direkt', text: 'Direkt', pageId: 'start' },
      isOpen: false,
    });
    assert.ok(isTaken);
    assert.deepEqual(await stored(), ['reihe-2.json', 'reihe.json']);
    assert.deepEqual([await rowsIn('reihe'), await rowsIn('reihe-2')], [['Alt'], ['Neu']]);
    const picked = await startStateOf(folder);
    assert.deepEqual(picked.errors, []);
    assert.deepEqual(listedIn(picked), ['reihe-2']);

    await back();
    assert.deepEqual(await stored(), ['reihe.json']);
    assert.equal(await readFile(join(folder, 'pages/start/page.html'), 'utf8'), page);
  });

  test(`${one.name}: a component brings the set it reads`, async (t) => {
    const { folder, stored, dir } = await productIn(t, (folder) => writeComponentPick(folder, one));
    const html = await readFile(join(folder, dir, 'nested.html'), 'utf8');
    await writeFiles(folder, {
      [`${dir}/nested.html`]: `${html}${rowsOf('reihe')}`,
      [`${dir}/data/nested.json`]: JSON.stringify({ sets: { reihe: setOf('Neu') } }),
      [`${dir}/data/silent.json`]: JSON.stringify({ sets: { andere: setOf('Andere') } }),
    });
    assert.deepEqual(alternativeRowsOf(await startStateOf(folder), 'nested', 'reihe'), ['Neu']);
    assert.deepEqual(await stored(), []);

    await take(folder, { section: one.piece, id: 'nested', component: true });
    assert.deepEqual(await stored(), ['reihe.json']);
    const picked = await startStateOf(folder);
    assert.deepEqual(picked.errors, []);
    assert.deepEqual(listedIn(picked), ['reihe']);
  });

  for (const replaces of [false, true])
    test(`${one.name}: the names after the pick of a ${replaces ? 'changed' : 'new'} section keep the rows of its moved set`, async (t) => {
      const { folder, stored, rowsIn, dir, id } = await productIn(t, (folder) =>
        writeSectionPick(folder, one, { replaces }),
      );
      const listWith = (text) =>
        `<div class="stufen">@for (one of reihe(); track one.titel) {<article class="stufe"><strong>{{ one.titel }}</strong><p>${text}</p></article>}</div>`;
      await writeFiles(folder, {
        'data/reihe.json': JSON.stringify(setOf('Alt')),
        [`${dir}/fresh.html`]: `<h2>Ablauf</h2>${listWith('Schritt')}${listWith('Weg')}`,
        [`${dir}/data/fresh.json`]: JSON.stringify({ sets: { reihe: setOf('Neu', 'Auch neu') } }),
      });
      const back = await keptIn(t, folder);
      const { picked } = await take(folder, {
        section: replaces ? one.section : 'new-sections',
        id: 'fresh',
        after: !replaces,
      });
      const usesOf = async () => {
        const state = await startStateOf(folder);
        assert.deepEqual(state.errors, []);
        assert.deepEqual(listedIn(state), ['reihe-2']);

        return state.dataSets.find((set) => set.id === 'reihe-2').uses;
      };
      const uses = await usesOf();
      assert.ok(uses.length, 'the picked section reads the moved set');

      const split = await standingSplitOf(folder, { open: new Map(), ...picked });
      const names = Object.fromEntries([...split.asked.keys()].map((key, at) => [key, `Name ${'ABCDEFGH'[at]}`]));
      const { state, renamed } = await writeNames(folder, { split, answer: { names, same: [] } });
      assert.equal(state, 'named');

      const html = await readFile(join(folder, `elements/${id}/${id}.html`), 'utf8');
      const placed = /studio-component-([\w-]+)/u.exec(html)[1];
      assert.ok(Object.values(renamed).includes(placed), `the component in the rows has its new id: ${placed}`);
      assert.equal(html.match(/of reihe2\(\)/gu).length, 2);
      assert.match(
        await readFile(join(folder, `elements/${id}/${id}.component.ts`), 'utf8'),
        /reihe2 = injectStudioRows\('reihe-2'\)/u,
      );
      assert.deepEqual(await usesOf(), uses);
      assert.deepEqual([await rowsIn('reihe'), await rowsIn('reihe-2')], [['Alt'], ['Neu', 'Auch neu']]);

      await back();
      assert.deepEqual(await stored(), ['reihe.json']);
      const undone = await startStateOf(folder);
      assert.deepEqual(undone.errors, []);
      assert.deepEqual(listedIn(undone), []);
    });
}
