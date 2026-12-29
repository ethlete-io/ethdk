import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { readDataSets, writeDataRow } from './data-sets.mjs';
import { startStateOf } from './product-state.mjs';
import { writeSetTypes } from './set-types.mjs';

const PRODUCTS = [
  {
    product: 'lagerleitstand',
    kind: 'lieferungen',
    lists: ['naechste-fuenf', 'neu'],
    own: 'rampe',
    entries: ['ulme', 'birke', 'ahorn'],
  },
  {
    product: 'tischlerei',
    kind: 'moebel',
    lists: ['auswahl', 'lager'],
    own: 'menge',
    entries: ['bank', 'tisch', 'regal'],
  },
  {
    product: 'sportverein',
    kind: 'teams',
    lists: ['tabelle', 'gegner'],
    own: 'punkte',
    entries: ['nord', 'sued', 'west'],
  },
];

const memberOf = (id) => id.replace(/-(.)/gu, (_, letter) => letter.toUpperCase());
const pageOf = (lists, own) =>
  `<main>${lists
    .map(
      (list, index) =>
        `<section data-section="${list}" data-name="${list}"><h2>${list}</h2>@for (one of ${memberOf(list)}(); track one.id) {<p>{{ one.name }}${index ? '' : ` {{ one.${own} }}`}</p>}</section>`,
    )
    .join('')}</main>\n`;

for (const { product, kind, lists, own, entries } of PRODUCTS) {
  const [first, second] = lists;
  const [one, two, three] = entries;
  const kindFile = `data/entries/${kind}.json`;
  const KIND = {
    fields: { id: 'Kennung', name: 'Name', bild: 'Bild' },
    images: ['bild'],
    entries: Object.fromEntries(entries.map((id) => [id, { name: `Name ${id}`, bild: `bild-${id}` }])),
  };
  const SETS = {
    [first]: {
      name: 'Erste',
      entries: kind,
      fields: { [own]: 'Eigenes' },
      rows: [
        { id: two, [own]: '1' },
        { id: one, [own]: '2' },
      ],
    },
    [second]: { name: 'Zweite', entries: kind, rows: [one, two, three].map((id) => ({ id })) },
  };

  const productIn = async (t, files = {}) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-one-entry-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const folder = join(dir, '.ethlete/design', product);
    const write = async (path, content) => {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), typeof content === 'string' ? content : JSON.stringify(content));
    };
    for (const [path, content] of Object.entries(files)) await write(path, content);
    const json = async (path) => JSON.parse(await readFile(join(folder, path), 'utf8'));

    return { folder, write, json };
  };
  const STANDING = {
    [kindFile]: KIND,
    ...Object.fromEntries(lists.map((id) => [`data/${id}.json`, SETS[id]])),
  };
  const variantOf = (round, id, { html, data }) => ({
    [`${round}/${id}.html`]: html,
    [`${round}/${id}.css`]: '',
    [`${round}/data/${id}.json`]: data,
    [`${round}/${id}.json`]: { name: id, why: 'Weil.', recommended: true, page: { name: 'Start' } },
  });

  test(`${product}: a list shows its entries in its own order, with its own fields`, async (t) => {
    const { folder } = await productIn(t, STANDING);
    const errors = [];
    const sets = await readDataSets(folder, errors);

    assert.deepEqual(errors, []);
    assert.deepEqual(sets[first].rows, [
      { id: two, name: `Name ${two}`, bild: `bild-${two}`, [own]: '1' },
      { id: one, name: `Name ${one}`, bild: `bild-${one}`, [own]: '2' },
    ]);
    assert.deepEqual(sets[first].images, ['bild']);
  });

  test(`${product}: a page reads the id of a row whose entries declare no field for it, and it stays as it is`, async (t) => {
    const { name, bild } = KIND.fields;
    const { folder, write, json } = await productIn(t, {
      ...STANDING,
      [kindFile]: { ...KIND, fields: { name, bild } },
    });
    for (const [path, content] of Object.entries(
      variantOf('pages/start/layouts-round-1', 'a', {
        html: pageOf(lists, own).replaceAll('<p>', '<p>{{ one.id }} '),
        data: { sets: {} },
      }),
    ))
      await write(path, content);

    const [variant] = (await startStateOf(folder)).layoutRounds[0].variants;
    assert.equal(variant.page.component.error, undefined);
    await adoptOption(folder, { step: 'startseite', round: 1, id: 'a' });
    const { errors, dataRows } = await startStateOf(folder);
    assert.deepEqual(errors, []);
    assert.deepEqual(
      dataRows[first].map(({ id }) => id),
      [two, one],
    );

    const edit = (fields) => writeDataRow(folder, { id: first, shown: dataRows[first], at: 1, fields });
    await assert.rejects(edit({ id: `${one}-neu` }), /steht fest/u);
    await edit({ name: 'Neu' });
    assert.deepEqual((await json(kindFile)).entries[one], { name: 'Neu', bild: `bild-${one}` });
  });

  test(`${product}: an edited cell of an entry shows in every list, one of the list stays there`, async (t) => {
    const { folder, json } = await productIn(t, STANDING);
    const rowsIn = async (id) => (await readDataSets(folder))[id].rows;
    const edit = async (id, at, fields) => writeDataRow(folder, { id, shown: await rowsIn(id), at, fields });

    await edit(first, 0, { name: 'Neu' });
    assert.equal((await rowsIn(second))[1].name, 'Neu');
    await edit(first, 0, { [own]: '9' });
    assert.deepEqual((await json(`data/${first}.json`)).rows, [
      { id: two, [own]: '9' },
      { id: one, [own]: '2' },
    ]);

    await edit(first, 0, null);
    assert.deepEqual((await json(`data/${first}.json`)).rows, [{ id: one, [own]: '2' }]);
    assert.equal((await rowsIn(second)).length, 3);

    await edit(second, null, {});
    assert.equal((await rowsIn(second))[3].id, `${kind}-1`);
    assert.equal((await rowsIn(first)).length, 1);
  });

  test(`${product}: an edit of a list keeps what was written to its entries since the person saw it`, async (t) => {
    const { folder, write, json } = await productIn(t, STANDING);
    const seen = await readDataSets(folder);
    const edit = (id, at, fields) => writeDataRow(folder, { id, shown: seen[id].rows, at, fields });

    await edit(first, 0, { name: 'Neu' });
    await edit(second, 1, { bild: 'anderes' });
    await edit(first, 0, { [own]: '9' });
    assert.deepEqual((await json(kindFile)).entries[two], { name: 'Neu', bild: 'anderes' });

    const list = await json(`data/${first}.json`);
    await write(`data/${first}.json`, { ...list, rows: [{ id: three, [own]: '7' }, ...list.rows] });
    await edit(first, 0, { name: 'Neuer' });
    await edit(first, 1, null);
    assert.deepEqual((await json(`data/${first}.json`)).rows, [
      { id: three, [own]: '7' },
      { id: two, [own]: '9' },
    ]);
    assert.equal((await json(kindFile)).entries[two].name, 'Neuer');
    assert.equal((await json(kindFile)).entries[three].name, `Name ${three}`);
    await assert.rejects(edit(first, 1, { name: 'Weg' }), /„Erste“ ist nicht gespeichert/u);
  });

  test(`${product}: a list that names a missing entry says so`, async (t) => {
    const { folder } = await productIn(t, {
      ...STANDING,
      [`data/${second}.json`]: { name: 'Zweite', entries: kind, rows: [{ id: 'fehlt' }] },
    });
    const errors = [];

    assert.deepEqual(Object.keys(await readDataSets(folder, errors)), [first]);
    assert.deepEqual(errors, [
      `data/${second}.json ist ungültig: rows: Zeile 1 nennt den Eintrag "fehlt", ${kindFile} hat ihn nicht`,
    ]);
  });

  test(`${product}: the pick brings the lists with their entries once, a later one changes an entry everywhere`, async (t) => {
    const { folder, write, json } = await productIn(
      t,
      variantOf('pages/start/layouts-round-1', 'a', {
        html: pageOf(lists, own),
        data: { entries: { [kind]: KIND }, sets: SETS },
      }),
    );
    const drawn = (await startStateOf(folder)).layoutRounds[0].variants[0].page.component;
    assert.equal(drawn.error, undefined);
    assert.deepEqual(
      drawn.dataSets.map(({ rows }) => rows.length),
      [2, 3],
    );

    await adoptOption(folder, { step: 'startseite', round: 1, id: 'a' });
    assert.deepEqual(Object.keys((await json(kindFile)).entries), entries);
    assert.deepEqual(await json(`data/${second}.json`), SETS[second]);
    const state = await startStateOf(folder);
    assert.deepEqual(
      state.dataRows[second].map(({ name }) => name),
      entries.map((id) => `Name ${id}`),
    );

    const next = variantOf('pages/start/layouts-round-2', 'a', {
      html: pageOf(lists, own),
      data: { entries: { [kind]: { entries: { [one]: { name: 'Umbenannt' } } } } },
    });
    for (const [path, content] of Object.entries(next)) await write(path, content);
    const [changed] = (await startStateOf(folder)).layoutRounds.find(({ number }) => number === 2).variants;
    assert.deepEqual(
      changed.page.component.dataSets.map(({ id, rows }) => [id, rows.find((row) => row.id === one).name]),
      [...lists].sort().map((id) => [id, 'Umbenannt']),
    );
    await adoptOption(folder, { step: 'startseite', round: 2, id: 'a' });
    const { dataRows } = await startStateOf(folder);
    for (const id of lists) assert.equal(dataRows[id].find((row) => row.id === one).name, 'Umbenannt');
    assert.equal((await json(kindFile)).entries[one].bild, `bild-${one}`);
  });

  test(`${product}: TypeScript knows the fields of the entry and of the list`, async (t) => {
    const { folder } = await productIn(t, STANDING);
    writeSetTypes(folder, Object.values(await readDataSets(folder)));

    assert.match(
      await readFile(join(folder, 'data-sets.d.ts'), 'utf8'),
      new RegExp(`rows: Record<'id' \\| 'name' \\| 'bild' \\| '${own}', string>\\[\\]`, 'u'),
    );
  });
}
