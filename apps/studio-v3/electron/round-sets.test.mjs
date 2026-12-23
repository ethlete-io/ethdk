import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { boardGroupsOf } from '../src/app/explorer-tree.ts';
import { adoptOption, pickRefusalOf } from './adopt.mjs';
import { dataReadsOf, dataSetIdsIn } from './data-loops.mjs';
import { startStateOf } from './product-state.mjs';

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

  test(`${product}: a further page brings its sets too, an id a shared part reads with other rows is refused`, async (t) => {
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
    assert.match(variantOf(open, 'a').page.component.refusals?.join('\n') ?? '', /"reihe".*neue id/u);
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
