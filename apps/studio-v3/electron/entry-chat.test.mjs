import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptDirect, adoptOption } from './adopt.mjs';
import { writeDataRow } from './data-sets.mjs';
import { PICKS, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';

const kindFile = 'data/entries/items.json';
const fields = { name: 'Name' };
const standing = { item: { name: 'Before' }, other: { name: 'Other' } };
const list = { name: 'List', entries: 'items', rows: [{ id: 'item' }] };
const dataOf = (entries, sets = {}) => JSON.stringify({ entries: { items: { fields, entries } }, sets });
const source = 'export class Section { readonly rows = input.required<readonly { id: string; name: string }[]>(); }';
const rowsOf = (member) => `@for (row of ${member}(); track row.id) {<p>{{ row.name }}</p>}`;

for (const fixture of PICKS) {
  for (const { label, direct, sets, reads, rename } of [
    { label: 'direct entry-only change through a page input', direct: true, rename: true },
    {
      label: 'picked entry and set through a page input',
      sets: { 'rows-of-the-page': { ...list, rows: [...list.rows, { id: 'unread' }] } },
      rename: true,
    },
    { label: 'picked section reads the set itself', reads: true, rename: true },
    { label: 'picked new entry that no list names' },
  ]) {
    test(`${fixture.name}: ${label}`, async (t) => {
      const root = await mkdtemp(join(tmpdir(), 'studio-v3-entry-chat-'));
      t.after(() => rm(root, { recursive: true, force: true }));
      const folder = join(root, fixture.name);
      const { dir, files } = await writeSectionPick(folder, fixture, { replaces: true });
      const { section } = fixture;
      const element = `elements/${section}/${section}`;
      const page = 'pages/start/page';
      const attr = `studio-element-${section}`;
      const html = rowsOf('rows');
      await rm(join(folder, dir), { recursive: true });
      await writeFiles(folder, {
        [kindFile]: JSON.stringify({ fields, entries: standing }),
        'data/rows-of-the-page.json': JSON.stringify(list),
        'data/second-list.json': JSON.stringify({ ...list, name: 'Second list' }),
        [`${page}.html`]: files[`${page}.html`].replace(attr, `${attr} [rows]="rowsOfThePage()"`),
        [`${element}.html`]: html,
        [`${element}.component.ts`]: source,
        [`${dir}/fresh.json`]: JSON.stringify({ name: 'Fresh', why: 'Rename', ...(direct && { direct }) }),
        [`${dir}/fresh.html`]: `<div>${reads ? rowsOf('rowsOfThePage') : html}</div>`,
        [`${dir}/fresh.css`]: '',
        [`${dir}/fresh.component.ts`]: source,
        [`${dir}/data/fresh.json`]: dataOf(
          {
            unseen: { name: 'Unseen' },
            ...(sets && { unread: { name: 'Unread' } }),
            ...(rename && { item: { name: 'After' } }),
          },
          sets,
        ),
        ...(!direct && {
          [`${dir}/other.json`]: JSON.stringify({ name: 'Other', why: 'Different proposal' }),
          [`${dir}/other.html`]: html,
          [`${dir}/other.css`]: '',
          [`${dir}/other.component.ts`]: source,
          [`${dir}/data/other.json`]: dataOf({ other: { name: 'Sibling' } }),
        }),
      });

      const open = await startStateOf(folder);
      const round = open.sectionRounds.find((round) => round.section === section && round.number === 1);
      const alternative = round.alternatives.find(({ id }) => id === 'fresh');
      assert.equal(alternative.component.error, undefined);
      assert.match(await readFile(join(folder, `${page}.component.ts`), 'utf8'), /rowsOfThePage = injectStudioRows/u);
      const name = rename ? 'After' : 'Before';
      assert.deepEqual(open.dataRows['rows-of-the-page'], [{ id: 'item', name: 'Before' }]);
      assert.equal(alternative.component.dataSets.find(({ id }) => id === 'rows-of-the-page').rows[0].name, name);

      const change = { id: 'rename', text: 'Rename', pageId: 'start' };
      const result = direct
        ? await adoptDirect(folder, { pageId: 'start', round, change, isOpen: false })
        : await adoptOption(folder, { step: 'startseite', section, id: 'fresh', round: 1, change });
      assert.ok(result?.picked);
      assert.deepEqual(JSON.parse(await readFile(join(folder, kindFile), 'utf8')).entries, {
        ...standing,
        item: { name },
      });
      const picked = await startStateOf(folder);
      assert.deepEqual(picked.errors, []);
      for (const id of ['rows-of-the-page', 'second-list']) {
        assert.deepEqual(picked.dataRows[id], [{ id: 'item', name }]);
      }
    });
  }
}

for (const fixture of PICKS) {
  for (const { label, direct, reads } of [
    { label: 'pick, list as input' },
    { label: 'pick, section reads the list', reads: true },
    { label: 'direct change, list as input', direct: true },
    { label: 'direct change, section reads the list', direct: true, reads: true },
  ]) {
    test(`${fixture.name}: one changed field keeps the field typed meanwhile (${label})`, async (t) => {
      const root = await mkdtemp(join(tmpdir(), 'studio-v3-entry-chat-'));
      t.after(() => rm(root, { recursive: true, force: true }));
      const folder = join(root, fixture.name);
      const { dir, files } = await writeSectionPick(folder, fixture, { replaces: true });
      const { section } = fixture;
      const element = `elements/${section}/${section}`;
      const page = 'pages/start/page';
      const attr = `studio-element-${section}`;
      const htmlOf = (member) =>
        `<div>@for (row of ${member}(); track row.id) {<p>{{ row.name }} {{ row.note }}</p>}</div>`;
      await rm(join(folder, dir), { recursive: true });
      await writeFiles(folder, {
        [kindFile]: JSON.stringify({
          fields: { ...fields, note: 'Note' },
          entries: { item: { name: 'Before', note: 'Old note' }, other: { name: 'Other', note: 'Other note' } },
        }),
        'data/rows-of-the-page.json': JSON.stringify(list),
        [`${page}.html`]: files[`${page}.html`].replace(attr, `${attr} [rows]="rowsOfThePage()"`),
        [`${element}.html`]: htmlOf('rows'),
        [`${element}.component.ts`]: source,
        [`${dir}/fresh.json`]: JSON.stringify({ name: 'Fresh', why: 'Rename', ...(direct && { direct }) }),
        [`${dir}/fresh.html`]: htmlOf(reads ? 'rowsOfThePage' : 'rows'),
        [`${dir}/fresh.css`]: '',
        [`${dir}/fresh.component.ts`]: source,
        [`${dir}/data/fresh.json`]: JSON.stringify({ entries: { items: { entries: { item: { name: 'After' } } } } }),
      });
      await writeDataRow(folder, {
        id: 'rows-of-the-page',
        shown: [{ id: 'item', name: 'Before', note: 'Old note' }],
        at: 0,
        fields: { note: 'Typed' },
      });

      const row = { id: 'item', name: 'After', note: 'Typed' };
      const open = await startStateOf(folder);
      const round = open.sectionRounds.find((one) => one.section === section && one.number === 1);
      const { component } = round.alternatives.find(({ id }) => id === 'fresh');
      assert.equal(component.error, undefined);
      assert.deepEqual(component.dataSets.find(({ id }) => id === 'rows-of-the-page').rows, [row]);

      const change = { id: 'rename', text: 'Rename', pageId: 'start' };
      const result = direct
        ? await adoptDirect(folder, { pageId: 'start', round, change, isOpen: false })
        : await adoptOption(folder, { step: 'startseite', section, id: 'fresh', round: 1, change });
      assert.ok(result?.picked);
      const picked = await startStateOf(folder);
      assert.deepEqual(picked.errors, []);
      assert.deepEqual(picked.dataRows['rows-of-the-page'], [row]);
      assert.deepEqual(JSON.parse(await readFile(join(folder, kindFile), 'utf8')).entries.other, {
        name: 'Other',
        note: 'Other note',
      });
    });
  }
}
