import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { adoptOption, pickErrorOf } from './adopt.mjs';
import { PICKS, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';

const { outputFiles } = await build({
  stdin: {
    contents: `
      export { ElementRef, Injector, runInInjectionContext, signal } from '@angular/core';
      export { injectStudioRows, STUDIO_DATA, STUDIO_OWN_SETS } from './design-data';
    `,
    loader: 'ts',
    resolveDir: fileURLToPath(new URL('../src/canvas', import.meta.url)),
  },
  bundle: true,
  write: false,
  format: 'esm',
});
const { ElementRef, Injector, runInInjectionContext, signal, injectStudioRows, STUDIO_DATA, STUDIO_OWN_SETS } =
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);

const listId = 'rows-of-the-page';
const fields = { name: 'Name' };
const before = [
  { id: 'item', name: 'Before' },
  { id: 'other', name: 'Other' },
];
const after = [{ id: 'item', name: 'After' }, before[1]];
const list = { name: 'List', entries: 'items', rows: before.map(({ id }) => ({ id })) };
const competingList = { name: 'Section list', fields, rows: [{ name: 'Section row' }] };
const source = 'export class Section { readonly rows = input.required<readonly { name: string }[]>(); }';
const listOf = (member) => `@for (row of ${member}(); track $index) {<p>{{ row.name }}</p>}`;

const rowsIn = (state, component, reader, id = listId) => {
  const injector = Injector.create({
    providers: [
      { provide: ElementRef, useValue: new ElementRef({ getAttribute: () => reader }) },
      { provide: STUDIO_DATA, useValue: signal(state.dataRows) },
      {
        provide: STUDIO_OWN_SETS,
        useValue: signal({
          rows: component?.frameData?.rows ?? {},
          renamed: component?.frameData ? component.frameData.renamed : {},
          reader: component?.setsReader ?? null,
        }),
      },
    ],
  });

  return runInInjectionContext(injector, () => injectStudioRows(id)());
};

const roundIn = async (t, fixture) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-v3-entry-open-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, fixture.name);
  const { dir, files } = await writeSectionPick(folder, fixture, { replaces: true });
  const page = 'pages/start/page';
  const element = `elements/${fixture.section}/${fixture.section}`;
  const attribute = `studio-element-${fixture.section}`;
  const variant = (id, member, data) => ({
    [`${dir}/${id}.json`]: JSON.stringify({ name: id, why: 'Alternative' }),
    [`${dir}/${id}.html`]: listOf(member),
    [`${dir}/${id}.css`]: '',
    [`${dir}/${id}.component.ts`]: source,
    [`${dir}/data/${id}.json`]: JSON.stringify(data),
  });
  await rm(join(folder, dir), { recursive: true });
  await writeFiles(folder, {
    'data/entries/items.json': JSON.stringify({
      fields,
      entries: Object.fromEntries(before.map(({ id, name }) => [id, { name }])),
    }),
    [`data/${listId}.json`]: JSON.stringify(list),
    'data/second-list.json': JSON.stringify({ ...list, name: 'Second list' }),
    [`${page}.html`]: files[`${page}.html`].replace(attribute, `${attribute} [rows]="rowsOfThePage()"`),
    [`${element}.html`]: listOf('rows'),
    [`${element}.component.ts`]: source,
    ...variant('rename', 'rows', {
      entries: { items: { entries: { item: { name: 'After' }, unused: { name: 'Unused' } } } },
      sets: { [listId]: { ...list, rows: [{ id: 'unused' }] } },
    }),
    ...variant('sibling', 'rowsOfThePage', { sets: { [listId]: competingList } }),
    ...variant('refused', 'rowsOfThePage', { sets: { [listId]: competingList, extra: competingList } }),
    [`${dir}/refused.html`]: listOf('rowsOfThePage').replaceAll(/\brow\b/gu, 'rowsOfThePage') + listOf('extra'),
    [`${dir}/refused.component.ts`]: source.replace(
      / \}$/u,
      ` readonly rowsOfThePage = injectStudioRows('${listId}'); }`,
    ),
  });

  const state = await startStateOf(folder);
  const { alternatives } = state.sectionRounds.find(
    ({ section, number }) => section === fixture.section && number === 1,
  );
  const componentOf = (id) => alternatives.find((alternative) => alternative.id === id).component;
  const take = async (id) => {
    const result = await adoptOption(folder, {
      step: 'startseite',
      section: fixture.section,
      id,
      round: 1,
      change: { id: 'pick', text: 'Pick', pageId: 'start' },
    });
    assert.ok(result?.picked);

    return startStateOf(folder);
  };

  return { state, componentOf, take, folder, page };
};

for (const fixture of PICKS) {
  test(`${fixture.name}: the page input shows the picked entry rows in the open variant`, async (t) => {
    const { state, componentOf, take, folder, page } = await roundIn(t, fixture);
    const rename = componentOf('rename');
    assert.equal(rename.error, undefined);
    assert.match(await readFile(join(folder, `${page}.component.ts`), 'utf8'), /rowsOfThePage = injectStudioRows/u);
    assert.match(await readFile(join(folder, `${page}.html`), 'utf8'), /\[rows\]="rowsOfThePage\(\)"/u);
    assert.deepEqual(rowsIn(state, state.page.component, null), before, 'Aktuell');
    assert.deepEqual(rowsIn(state, componentOf('sibling'), null), before, 'sibling frame');

    const shown = rowsIn(state, rename, null);
    assert.deepEqual(shown, after);
    const second = rowsIn(state, rename, null, 'second-list');
    assert.deepEqual(second, after);

    const picked = await take('rename');
    assert.deepEqual(picked.errors, []);
    assert.deepEqual(rowsIn(picked, picked.page.component, null), shown);
    assert.deepEqual(rowsIn(picked, picked.page.component, null, 'second-list'), second);
  });

  test(`${fixture.name}: a section list given a new ID at pick keeps the page's list in its frame`, async (t) => {
    const { state, componentOf, take } = await roundIn(t, fixture);
    const sibling = componentOf('sibling');
    assert.equal(sibling.error, undefined);
    assert.ok(sibling.setsReader);
    const pageRows = rowsIn(state, sibling, null);
    const sectionRows = rowsIn(state, sibling, sibling.setsReader);
    assert.deepEqual(pageRows, before);
    assert.deepEqual(sectionRows, competingList.rows);

    const picked = await take('sibling');
    assert.deepEqual(picked.errors, []);
    assert.deepEqual(rowsIn(picked, picked.page.component, null), pageRows);
    assert.deepEqual(rowsIn(picked, picked.page.component, null, `${listId}-2`), sectionRows);
  });

  test(`${fixture.name}: a refused pick still shows its own lists beside the page's list`, async (t) => {
    const { state, componentOf, folder } = await roundIn(t, fixture);
    const refused = componentOf('refused');
    assert.equal(refused.error, undefined);
    assert.ok(refused.setsReader);
    assert.match(
      (await pickErrorOf(folder, { section: fixture.section, round: 1, id: 'refused' })) ?? '',
      /"rowsOfThePage".*benenne/u,
    );
    assert.deepEqual(
      {
        page: rowsIn(state, refused, null),
        section: rowsIn(state, refused, refused.setsReader),
        extra: rowsIn(state, refused, refused.setsReader, 'extra'),
      },
      { page: before, section: competingList.rows, extra: competingList.rows },
    );
  });
}
