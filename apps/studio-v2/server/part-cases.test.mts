import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import {
  caseTextOf,
  isLegacyBoard,
  legacyCasesOf,
  partCaseNotesOf,
  partCaseSourceOf,
  partCatalogueOf,
  readPartCases,
  registeredThemesOf,
  sdkCaseNotesFor,
  writeCaseNote,
} from './part-cases.mts';
import { designRootOf, notesOf } from './sketch-actions.mts';

const part = 'components/example';
const theme = { surface: 'raised', color: null };
const cell = {
  id: 'raised-focus',
  row: 'raised',
  column: 'focus',
  inputs: { size: 'sm' },
  interaction: 'focus-visible',
  theme,
};
const address = { product: 'sdk', part, consumer: 'example' };

const fixture = (t: { after: (fn: () => void) => void }) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-case-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const project = join(root, 'consumer');
  const sdk = join(root, 'sdk');
  const sdkDesign = designRootOf(sdk);
  const dir = join(sdkDesign, 'sdk');
  const board = join(dir, 'merged-v2', part);
  const write = (file: string, value: unknown) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(value));
  };
  write(join(designRootOf(project), 'config.json'), {
    products: {
      example: { base: '@ethlete/components', themes: { surface: ['raised'] } },
      another: { base: '@ethlete/components' },
      standalone: {},
    },
  });
  write(join(dir, 'merged-v2.json'), { [part]: { variant: 'b' } });
  write(join(board, 'direction.component.ts'), {});
  write(join(board, 'cases.json'), [
    cell,
    { ...cell, column: 'duplicate' },
    { ...cell, id: 'stale', theme: { surface: 'missing', color: null } },
  ]);

  return { project, sdk, sdkDesign, dir };
};

test('reads an indexed SDK board using the selected consumer themes', (t) => {
  const roots = fixture(t);
  const source = partCaseSourceOf(roots, address);
  assert.ok(source);
  assert.deepEqual(readPartCases(source), [cell]);
  assert.equal(partCaseSourceOf(roots, { ...address, consumer: 'standalone' }), null);
  assert.equal(partCaseSourceOf(roots, { ...address, part: '../example' }), null);
  assert.deepEqual(partCatalogueOf(roots).consumers, ['example', 'another']);
  assert.equal(partCatalogueOf(roots).parts[0]?.entry, source.entry);
});

test('draws a legacy SDK board with the live component beside the part folder, and keeps the board for its cases', (t) => {
  const roots = fixture(t);
  const legacyPart = 'components/legacy';
  const board = join(roots.dir, legacyPart, 'legacy.ts');
  const live = join(roots.dir, 'live', `${legacyPart}.component.ts`);
  mkdirSync(dirname(board), { recursive: true });
  writeFileSync(board, 'export default { states: {}, grid: { rows: {}, columns: [] }, render: () => ({}) };');
  writeFileSync(join(roots.dir, 'merged.json'), JSON.stringify({ [legacyPart]: { variant: 'a' } }));
  const entryOf = () => partCatalogueOf(roots).parts.find(({ part }) => part === legacyPart)?.entry;
  assert.equal(entryOf(), board);
  assert.equal(partCaseSourceOf(roots, { ...address, part: legacyPart })?.live, null);

  mkdirSync(dirname(live), { recursive: true });
  writeFileSync(live, '');
  assert.equal(entryOf(), live);
  const source = partCaseSourceOf(roots, { ...address, part: legacyPart });
  assert.equal(source?.entry, board);
  assert.equal(source?.live, live);
});

test('lists a merged legacy SDK board that has states but no grid', (t) => {
  const roots = fixture(t);
  const legacyPart = 'foundations/ungridded';
  const board = join(roots.dir, legacyPart, 'ungridded.ts');
  mkdirSync(dirname(board), { recursive: true });
  writeFileSync(board, 'export default { states: { rest: {} }, render: () => ({}) };');
  writeFileSync(join(roots.dir, 'merged.json'), JSON.stringify({ [legacyPart]: { variant: 'a' } }));
  assert.equal(partCatalogueOf(roots).parts.find(({ part }) => part === legacyPart)?.entry, board);
  assert.equal(partCaseSourceOf(roots, { ...address, part: legacyPart })?.entry, board);
});

test('gives every catalogue part the fields of a design part, so the shell can read its widths', (t) => {
  const [part] = partCatalogueOf(fixture(t)).parts;
  assert.ok(part);
  assert.deepEqual(
    { widths: part.widths, discarded: part.discarded, parent: part.parent, scale: part.scale },
    { widths: [], discarded: [], parent: null, scale: {} },
  );
});

test('persists and filters an open cell note by consumer project and product', (t) => {
  const roots = fixture(t);
  const body = { ...address, caseId: cell.id, theme, text: ' Focus ring ', point: { x: 7, y: 13 } };
  for (const invalid of [
    { ...body, caseId: 'stale' },
    { ...body, theme: { ...theme, color: 'other' } },
    { ...body, point: { x: 1, y: NaN } },
  ]) {
    assert.equal(writeCaseNote(roots, invalid).ok, false);
  }
  assert.deepEqual(notesOf(roots.sdkDesign, 'sdk'), []);
  const stored = writeCaseNote(roots, body);
  assert.ok(stored.ok);
  assert.deepEqual(partCaseNotesOf(roots.sdkDesign, address, roots.project), [
    {
      id: cell.id,
      theme,
      note: { id: stored.id, text: 'Focus ring', round: null, direction: null, point: body.point },
    },
  ]);
  assert.deepEqual(partCaseNotesOf(roots.sdkDesign, { ...address, consumer: 'another' }, roots.project), []);
  assert.deepEqual(partCaseNotesOf(roots.sdkDesign, address, roots.project + '-copy'), []);
  assert.equal(existsSync(join(roots.dir, 'sketches')), false);
});

test('keeps legacy grid positions and includes states outside the grid', () => {
  const cases = legacyCasesOf({
    states: { normal: { disabled: false }, focus: { interaction: 'focus-visible' }, pending: { loading: true } },
    grid: { columns: ['rest', 'key'], rows: { normal: { rest: 'normal', key: 'focus' } } },
  });
  assert.deepEqual(
    cases.map(({ id, row, column, interaction }) => [id, row, column, interaction]),
    [
      ['normal', 'normal', 'rest', 'rest'],
      ['focus', 'normal', 'key', 'focus-visible'],
      ['pending', 'pending', 'rest', 'rest'],
    ],
  );
});

test('draws each state of a legacy board without a grid as its own case', () => {
  const cases = legacyCasesOf({ states: { catalogue: { view: 'catalogue' }, construction: { view: 'construction' } } });
  assert.deepEqual(
    cases.map(({ id, row, column, inputs }) => [id, row, column, inputs]),
    [
      ['catalogue', 'catalogue', 'rest', { view: 'catalogue' }],
      ['construction', 'construction', 'rest', { view: 'construction' }],
    ],
  );
});

test('takes a part with states and a render function as a legacy board, with or without a grid', () => {
  const render = () => ({ body: '', styles: '' });
  assert.ok(isLegacyBoard({ states: { rest: {} }, render }));
  assert.ok(isLegacyBoard({ states: { rest: {} }, grid: { columns: [], rows: {} }, render }));
  assert.equal(isLegacyBoard({ states: { rest: {} } }), false);
  assert.equal(isLegacyBoard(class Direction {}), false);
  assert.equal(isLegacyBoard(undefined), false);
});

test('hands an open SDK cell note to its consumer with case and theme', (t) => {
  const roots = fixture(t);
  const stored = writeCaseNote(roots, { ...address, caseId: cell.id, theme, text: 'Focus ring' });
  assert.ok(stored.ok);
  const [found, ...rest] = sdkCaseNotesFor(roots.sdkDesign, roots.project, (product) => product === 'example');
  assert.deepEqual(rest, []);
  assert.ok(found);
  assert.equal(found.id, stored.id);
  assert.equal(found.consumer, 'example');
  assert.equal(caseTextOf(found.note), ' on case raised-focus in theme surface raised, color default');
  assert.deepEqual(
    sdkCaseNotesFor(roots.sdkDesign, roots.project, (product) => product === 'another'),
    [],
  );
  assert.deepEqual(
    sdkCaseNotesFor(roots.sdkDesign, roots.project + '-copy', () => true),
    [],
  );
  assert.equal(caseTextOf({ ...found.note, caseContext: undefined } as typeof found.note), '');
});

test('finds a cell note written through a symlinked project path from the real path, and back', (t) => {
  const roots = fixture(t);
  const link = roots.project + '-link';
  symlinkSync(roots.project, link);
  const stored = writeCaseNote({ ...roots, project: link }, { ...address, caseId: cell.id, theme, text: 'Focus ring' });
  assert.ok(stored.ok);
  const ids = (project: string) => sdkCaseNotesFor(roots.sdkDesign, project, () => true).map(({ id }) => id);
  assert.deepEqual(ids(roots.project), [stored.id]);
  assert.deepEqual(ids(link), [stored.id]);
  assert.deepEqual(
    partCaseNotesOf(roots.sdkDesign, address, roots.project).map(({ note }) => note.id),
    [stored.id],
  );
});

test('offers the theme names the consumer registers, then the configured names no theme part registers', async (t) => {
  const roots = fixture(t);
  const fallback = { surface: ['raised'], color: [] };
  assert.deepEqual(await registeredThemesOf(roots.project, 'example', fallback), fallback);
  const colors = join(designRootOf(roots.project), 'example', 'foundations', 'colors');
  mkdirSync(colors, { recursive: true });
  writeFileSync(join(designRootOf(roots.project), 'example', 'merged.json'), '{"foundations/colors":{"variant":"a"}}');
  writeFileSync(
    join(colors, 'direction.component.ts'),
    "export const surfaceThemes = [{ name: 'surface-1' }];\nexport const colorThemes = [{ name: 'accent' }];\n",
  );
  assert.deepEqual(await registeredThemesOf(roots.project, 'example', fallback), {
    surface: ['surface-1', 'raised'],
    color: ['accent'],
  });
});
