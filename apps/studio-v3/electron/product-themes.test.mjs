import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { productThemesOf } from '../src/app/direction-theme.ts';
import { adoptOption, undoChange } from './adopt.mjs';
import { stepFactsOf } from './agent-session.mjs';
import { startStateOf } from './product-state.mjs';
import { storeBase } from './sdk-base.mjs';
import { sdkCheckOf } from './sdk-rules.mjs';
import { renamedLevelsOf } from './surface-names.mjs';

const SOURCE = fileURLToPath(new URL('./fixtures/split-pages/tischlerei', import.meta.url));
const COLORS = 'foundations/colors';
const direction = JSON.parse(await readFile(new URL('./fixtures/direction-glass.json', import.meta.url), 'utf8'));
const glass = JSON.parse(await readFile(new URL('./fixtures/colors-round-glass.json', import.meta.url), 'utf8'));

const productOf = async (t, base) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-product-themes-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, 'produkt');
  await cp(SOURCE, folder, { recursive: true });
  await rm(join(folder, COLORS), { recursive: true });
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'start', 'direction.json'), JSON.stringify({ round: 1, ...direction }));
  await writeFile(join(folder, 'start', 'colors-round-1.json'), JSON.stringify(glass));
  await storeBase(root, 'produkt', base);
  const textOf = (file) => readFile(join(folder, COLORS, file), 'utf8');

  return {
    root,
    folder,
    textOf,
    has: (file) => existsSync(join(folder, COLORS, file)),
    pick: (id, change) => adoptOption(folder, { step: 'farben', round: 1, id, change }),
    edit: async (from, to) => {
      const text = await textOf('themes.ts');
      assert.ok(text.includes(from), from);
      await writeFile(join(folder, COLORS, 'themes.ts'), text.replaceAll(from, to));
    },
  };
};

const [first, second] = glass.palettes;

test('with the SDK base a pick writes the themes as one file and no flat names', async (t) => {
  const { folder, has, pick, textOf } = await productOf(t, 'sdk');
  await pick(first.id);

  assert.equal(has('themes.ts'), true);
  assert.equal(has('colors.css'), false);
  const { colors, errors } = await startStateOf(folder);
  assert.deepEqual(errors, []);
  assert.deepEqual(colors.colors.themes, productThemesOf(direction, first.colors));
  const palette = Object.fromEntries(Object.entries(colors.colors).filter(([key]) => key !== 'themes'));
  assert.deepEqual(palette, first.colors);
  assert.deepEqual(JSON.parse(await textOf('colors.json')).colors, { material: first.colors.material });
});

test('a value or name changed in the file is what Studio draws, checks and tells the agent', async (t) => {
  const { root, folder, pick, edit } = await productOf(t, 'sdk');
  await pick(first.id);
  const before = (await startStateOf(folder)).colors.colors;
  const page = before.themes.surfaceThemes[0].background;
  await edit(`background: '${page}'`, "background: '1 2 3'");

  const { colors } = (await startStateOf(folder)).colors;
  assert.equal(colors.background, '#010203');
  assert.equal(productThemesOf(direction, colors).surfaceThemes[0].background, '1 2 3');

  await edit("name: 'dark-elevated'", "name: 'eigene'");
  assert.match(stepFactsOf(folder, 'schrift').join('\n'), /`eigene` \(dark, elevation 1\)/u);

  await edit(`color: '${before.themes.surfaceThemes[0].color}'`, "color: '1 2 3'");
  const findings = await sdkCheckOf({ root, productId: 'produkt', folder });
  assert.ok(
    findings.some(({ text }) => /surface text \(color\) is 1\.0:1/u.test(text)),
    JSON.stringify(findings),
  );
});

test('with the SDK base the colours of colors.json are never read: without the file nothing is picked', async (t) => {
  const { folder, textOf } = await productOf(t, 'sdk');
  await mkdir(join(folder, COLORS), { recursive: true });
  await writeFile(join(folder, COLORS, 'colors.json'), JSON.stringify({ round: 1, ...first }));

  const { colors, errors } = await startStateOf(folder);
  assert.equal(colors, null);
  assert.deepEqual(errors, []);
  assert.doesNotMatch(stepFactsOf(folder, 'schrift').join('\n'), /colors\.json/u);
  assert.match(await textOf('colors.json'), /"background"/u);
});

test('a file Studio cannot read is named and never drawn as something else', async (t) => {
  const { folder, pick, edit } = await productOf(t, 'sdk');
  await pick(first.id);
  await edit("name: 'accent'", 'name: accentName()');

  const { colors, errors } = await startStateOf(folder);
  assert.equal(colors, null);
  assert.match(errors.join('\n'), /foundations\/colors.*themes\.ts/u);
});

for (const base of ['sdk', null]) {
  test(`undo of a later pick brings the old files back, base ${base}`, async (t) => {
    const { folder, has, pick, textOf } = await productOf(t, base);
    await pick(first.id);
    const file = base ? 'themes.ts' : 'colors.css';
    const before = [await textOf(file), await textOf('colors.json')];
    const adopted = await readFile(join(folder, 'start', 'adopted.json'), 'utf8');
    await writeFile(join(folder, 'start', 'colors-round-2.json'), JSON.stringify(glass));
    await adoptOption(folder, {
      step: 'farben',
      round: 2,
      id: second.id,
      change: { id: 'c1', text: 'Farben', pageId: 'start', pick: true },
    });
    assert.notEqual(await textOf(file), before[0]);
    assert.equal((await startStateOf(folder)).undoId, 'c1');

    await undoChange(folder, 'c1');
    assert.deepEqual([await textOf(file), await textOf('colors.json')], before);
    assert.equal(await readFile(join(folder, 'start', 'adopted.json'), 'utf8'), adopted);
    assert.equal(has(base ? 'colors.css' : 'themes.ts'), false);
  });
}

test('a palette of the other type renames the levels every template names, and the undo takes both back', async (t) => {
  const { folder, pick } = await productOf(t, 'sdk');
  const light = { background: '#f7f1e8', surface: '#efe6da', border: '#d8cbbb', text: '#2a1d16', textMuted: '#5c4a3f' };
  const round = { ...glass, palettes: [first, { ...second, colors: { ...second.colors, ...light } }] };
  await writeFile(join(folder, 'start', 'colors-round-1.json'), JSON.stringify(round));
  await pick(first.id);
  const markup = (ground, one, two) =>
    `<div etProvideSurface="${ground}"><p [etProvideSurface]="'${one}'">dark-elevated</p>
<ng-container *ngIf="an"><b etProvideSurface='${two}'></b></ng-container>
@if (an) { <i [etProvideSurface]="an ? '${one}' : null"></i> }
<u [etProvideSurface]="stufe('dark')" title="dark"></u></div>`;
  const paths = ['elements/a/a.html', 'components/b/b.html', 'pages/startseite/a-round-1/x.html'];
  const old = markup('dark', 'dark-elevated', 'dark-elevated-2');
  for (const path of paths) {
    await mkdir(join(folder, path, '..'), { recursive: true });
    await writeFile(join(folder, path), old);
  }
  const textsOf = () => Promise.all(paths.map((path) => readFile(join(folder, path), 'utf8')));

  await pick(second.id, { id: 'c1', text: 'Farben', pageId: 'startseite' });
  assert.deepEqual(
    await textsOf(),
    paths.map(() => markup('light', 'light-elevated', 'light-elevated-2')),
  );
  const later = 'components/spaet/spaet.html';
  await mkdir(join(folder, later, '..'), { recursive: true });
  await writeFile(join(folder, later), markup('light', 'light-elevated', 'light-elevated-2'));
  await undoChange(folder, 'c1');
  assert.deepEqual(
    await textsOf(),
    paths.map(() => old),
  );
  assert.equal(
    await readFile(join(folder, later), 'utf8'),
    old,
    'what was drawn since names the levels that stand now',
  );
  assert.deepEqual(
    (await startStateOf(folder)).colors.colors.themes.surfaceThemes.map(({ name }) => name),
    ['dark', 'dark-elevated', 'dark-elevated-2'],
  );
});

test('a level goes by its place among the levels of its type, one without a counterpart to the nearest', () => {
  const level = (name, elevation, type = 'dark') => ({ name, elevation, type, isDefault: name === 'grund' });
  const before = [
    level('oben', 30),
    level('grund', 10),
    level('mitte', 20),
    level('ganz-oben', 40),
    level('tief', 5),
    level('hell', 0, 'light'),
  ];
  const after = [
    level('light', 0, 'light'),
    level('light-elevated', 1, 'light'),
    level('light-elevated-2', 2, 'light'),
  ];

  assert.deepEqual(Object.fromEntries(renamedLevelsOf(before, after)), {
    tief: 'light',
    grund: 'light',
    mitte: 'light-elevated',
    oben: 'light-elevated-2',
    'ganz-oben': 'light-elevated-2',
    hell: 'light',
  });
});

test('without the SDK base the pick writes the same bytes as before', async (t) => {
  const { has, pick, textOf } = await productOf(t, null);
  await pick(first.id);

  assert.equal(has('themes.ts'), false);
  assert.equal(
    await textOf('colors.json'),
    `${JSON.stringify({ round: 1, ...first, recommended: first.recommended === true }, null, 2)}\n`,
  );
  assert.equal(
    await textOf('colors.css'),
    await readFile(new URL('./fixtures/colors-standalone.css', import.meta.url), 'utf8'),
  );
});
