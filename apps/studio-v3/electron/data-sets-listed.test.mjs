import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { boardGroupsOf } from '../src/app/explorer-tree.ts';
import { setsOfRows, usedRowsOfSet } from '../src/app/data-set-way.ts';
import { adoptOption } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const ROUND = 'pages/start/layouts-round-1';
const setOf = (name) => ({ name, fields: { titel: 'Titel' }, rows: [{ titel: 'Eins' }, { titel: 'Zwei' }] });
const listedIn = ({ dataSets }) => boardGroupsOf({ dataSets }).flatMap(({ items }) => items.map(({ id }) => id));

for (const product of ['tischlerei', 'lagerleitstand']) {
  test(`${product}: the group Daten lists a set only once an adopted page reads it, in a loop, outside one or in a class`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-listed-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const folder = join(dir, '.ethlete/design', product);
    await cp(join(PAGES, product), folder, { recursive: true });
    await mkdir(join(folder, 'data'), { recursive: true });
    for (const id of ['reihe', 'anzahl', 'klasse', 'anders']) {
      await writeFile(join(folder, 'data', `${id}.json`), JSON.stringify(setOf(id)));
    }
    const variants = {
      a: `<section data-section="liste" data-name="Liste"><h1>Liste</h1>@for (one of reihe(); track one.titel) {<p>{{ one.titel }}</p>}</section>
<section data-section="summe" data-name="Summe"><h2>{{ anzahl().length }} Einträge</h2></section>
<section data-section="auswahl" data-name="Auswahl"><h2>Auswahl</h2>@for (one of kurz(); track one) {<b>{{ one }}</b>}</section>`,
      b: `<section data-section="weg" data-name="Weg"><h1>Weg</h1>@for (one of anders(); track one.titel) {<p>{{ one.titel }}</p>}</section>`,
    };
    for (const [id, html] of Object.entries(variants)) {
      await writeFile(join(folder, ROUND, `${id}.html`), html);
      await writeFile(join(folder, ROUND, `${id}.css`), '');
      await writeFile(
        join(folder, ROUND, `${id}.json`),
        JSON.stringify({ name: id.toUpperCase(), why: 'Weil.', recommended: id === 'a' }),
      );
    }
    await writeFile(
      join(folder, ROUND, 'a.component.ts'),
      'export class A {\n  protected kurz = computed(() => this.klasse().map((one) => one.titel));\n}\n',
    );

    const open = await startStateOf(folder);
    assert.deepEqual(listedIn(open), [], 'an open round lists none of its sets');
    assert.equal(open.dataSets.length, 4, 'its frames still get the rows');

    await adoptOption(folder, { step: 'startseite', round: 1, id: 'a' });
    const picked = await startStateOf(folder);
    assert.deepEqual(listedIn(picked), ['anzahl', 'klasse', 'reihe']);
    const usesOf = (id) => picked.dataSets.find((set) => set.id === id).uses.map(({ sectionId }) => sectionId);
    assert.deepEqual(usesOf('reihe'), ['liste']);
    assert.deepEqual(usesOf('anzahl'), ['summe']);
    assert.equal(usesOf('klasse').length, 1);
    assert.deepEqual(
      usedRowsOfSet(picked.dataSets, 'reihe').map(({ pageId, section, sectionName }) => [pageId, section, sectionName]),
      [['start', 'liste', 'Liste']],
    );
    const rows = ['reihe', 'anders'].map((set) => ({ value: set, set, children: [] }));
    const namedOn = (pageId) => [...setsOfRows(rows, { dataSets: picked.dataSets, pageId }).keys()];
    assert.deepEqual(namedOn('start'), ['reihe'], 'a set the page does not read is not named');
    assert.deepEqual(namedOn('weitere'), []);
  });
}
