import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption, undoChange } from './adopt.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { finishedSplitOf } from './split-start-page.mjs';
import { writeNames } from './split-names-write.mjs';

const KEYS = 'primary accent background surface border text textMuted success warning danger'.split(' ');
const iconOf = (path) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${path}" stroke="currentColor" fill="none"/></svg>`;

const lookOf = (hexes, { heading, base, icons }) => ({
  colors: Object.fromEntries(KEYS.map((key, at) => [key, `#${hexes.split(' ')[at]}`])),
  typography: { heading: { font: heading, weight: 600 }, body: { font: 'Inter' } },
  spacing: { base, steps: [1, 2, 3, 5, 8, 13, 20], radius: { sm: 0, md: 2, lg: 24 } },
  icons,
});
const PAPER = lookOf('7a4a21 2f5d50 faf6ef f1e9dc d8c9b2 2a2018 6b5a48 2f7d4a a86a12 b3362d', {
  heading: 'Fraunces',
  base: 5,
  icons: { set: 'drawn', name: 'Kerbe', style: 'grob geschnitten' },
});
const NIGHT = lookOf('38d6c4 ffb020 0b0f14 141b23 2a3644 eef3f7 9fb0c0 3ddc84 ffc53d ff5c5c', {
  heading: 'Jost',
  base: 4,
  icons: { set: 'material-sharp' },
});

const PRODUCTS = {
  tischlerei: { config: {}, title: 'Möbel nach Maß' },
  lagerleitstand: { config: { base: '@ethlete/components' }, title: 'Tor 4 wartet' },
};

const variantFiles = (round, id, { foundations, title, level }) => ({
  [`pages/start/layouts-round-${round}/${id}.json`]: JSON.stringify({
    name: `Entwurf ${id}`,
    why: 'Passt zur Aufgabe.',
    recommended: id === 'a',
    foundations,
  }),
  [`pages/start/layouts-round-${round}/${id}.html`]: `<main><section data-section="inhalt" class="inhalt" etProvideSurface="${level}"><h1>${title} ${id}</h1><studio-icon name="search"></studio-icon></section></main>`,
  [`pages/start/layouts-round-${round}/${id}.css`]: '.inhalt { padding: var(--space-4); }',
});

const roundFiles = (round, title) => ({
  ...variantFiles(round, 'a', { foundations: PAPER, title, level: 'light-elevated' }),
  [`pages/start/layouts-round-${round}/icons/a/search.svg`]: iconOf('M4 12h16'),
  ...variantFiles(round, 'b', { foundations: NIGHT, title, level: 'dark-elevated' }),
  [`pages/start/layouts-round-${round}/icons/b/kran.svg`]: iconOf('M6 2v20'),
});

const folderOf = async (t, name) => {
  const { config, title } = PRODUCTS[name];
  const root = await mkdtemp(join(tmpdir(), 'studio-look-pick-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, name);
  await writeFiles(root, { 'config.json': JSON.stringify({ products: { [name]: config } }) });
  await writeFiles(folder, { 'product.json': JSON.stringify({ name }), ...roundFiles(1, title) });
  assert.deepEqual((await startStateOf(folder)).errors, []);

  return folder;
};

const bytesOf = async (folder) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(folder, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
        .filter((path) => !/^start\/(?:chat\.json|adopted\.json|undo\/)|\/previous\//u.test(path))
        .sort()
        .map(async (path) => [path, await readFile(join(folder, path), 'base64')]),
    ),
  );
const pick = (folder, id, round = 1) =>
  adoptOption(folder, {
    step: 'startseite',
    round,
    id,
    change: { id: `wahl-${id}`, text: 'Übernommen.', pageId: 'start', pick: true },
  });
const htmlIn = async (folder) => {
  const elements = (await readdir(join(folder, 'elements'), { recursive: true }))
    .filter((file) => file.endsWith('.html'))
    .map((file) => join('elements', file));

  return (
    await Promise.all(['pages/start/page.html', ...elements].map((file) => readFile(join(folder, file), 'utf8')))
  ).join('\n');
};

const standsAs = async (folder, { colors, typography, spacing, icons }) => {
  const state = await startStateOf(folder);
  assert.deepEqual(state.errors, []);
  assert.ok(state.page);
  for (const key of KEYS) assert.equal(state.colors.colors[key], colors[key], key);
  assert.equal(state.typography.heading.font, typography.heading.font);
  assert.equal(state.spacing.base, spacing.base);
  assert.equal(state.icons.set, icons.set);
  assert.deepEqual(state.adopted.colors, {
    primary: colors.primary,
    background: colors.background,
    text: colors.text,
  });
  assert.equal(state.undoId?.startsWith('wahl-'), true);

  return state;
};

for (const name of Object.keys(PRODUCTS)) {
  test(`${name}: the first page brings its look, one undo takes both back, the other page can be picked then`, async (t) => {
    const folder = await folderOf(t, name);
    const before = await bytesOf(folder);
    const shown = (await startStateOf(folder)).layoutRounds;
    await pick(folder, 'a');
    const paper = await standsAs(folder, PAPER);
    assert.match(paper.iconSvgs.adopted.search, /M4 12h16/u);
    await undoChange(folder, 'wahl-a');
    const state = await startStateOf(folder);
    assert.deepEqual(await bytesOf(folder), before);
    assert.deepEqual(
      ['page', 'adopted', 'colors', 'typography', 'spacing', 'icons'].map((key) => state[key] ?? null),
      Array(6).fill(null),
    );
    assert.deepEqual(state.layoutRounds, shown);
    await pick(folder, 'b');
    const night = await standsAs(folder, NIGHT);
    assert.match(night.iconSvgs[night.icons.svgKey].kran, /M6 2v20/u);
    assert.match(await htmlIn(folder), /etProvideSurface="dark-elevated"/u);
  });

  test(`${name}: the names written after the pick go with its undo, and none are written after it`, async (t) => {
    const folder = await folderOf(t, name);
    const before = await bytesOf(folder);
    const answer = { names: { 'elements/inhalt': 'Neuer Name' }, same: [] };
    const naming = ({ split, round }) =>
      writeNames(folder, { split, round, answer, finished: finishedSplitOf(split, answer), changeId: 'wahl-a' });
    const { picked } = await pick(folder, 'a');
    await startStateOf(folder);
    assert.equal((await naming(picked)).state, 'named');
    assert.match(await readFile(join(folder, 'pages/start/page.html'), 'utf8'), /studio-element-neuer-name/u);
    assert.equal((await startStateOf(folder)).undoId, 'wahl-a');
    await undoChange(folder, 'wahl-a');
    assert.equal((await naming(picked)).state, 'dropped');
    await startStateOf(folder);
    assert.deepEqual(await bytesOf(folder), before);
  });

  test(`${name}: a later page sets its look over changed values, other pages follow it, open pages keep theirs, and it is undone`, async (t) => {
    const folder = await folderOf(t, name);
    await pick(folder, 'a');
    const spacing = join(folder, 'foundations/spacing/spacing.json');
    const changed = { ...JSON.parse(await readFile(spacing, 'utf8')), base: 7 };
    const further = 'pages/kontakt/kontakt.html';
    await writeFiles(folder, {
      'foundations/spacing/spacing.json': JSON.stringify(changed),
      [further]: '<main etProvideSurface="light-elevated">Kontakt</main>',
      ...roundFiles(2, 'Neu'),
    });
    await startStateOf(folder);
    const before = await bytesOf(folder);
    await pick(folder, 'b', 2);
    const after = await bytesOf(folder);
    assert.equal(JSON.parse(await readFile(spacing, 'utf8')).base, 4);
    const drawn = (files) =>
      Object.entries(files).filter(([path]) => path.includes('/layouts-round-') && path.endsWith('.html'));
    assert.deepEqual(drawn(after), drawn(before));
    const html = await htmlIn(folder);
    assert.match(html, /Neu b/u);
    assert.doesNotMatch(html, /light|nach Maß a|wartet a/u);
    const level = PRODUCTS[name].config.base ? 'dark-elevated' : 'light-elevated';
    assert.match(await readFile(join(folder, further), 'utf8'), new RegExp(`"${level}"`, 'u'));
    await undoChange(folder, 'wahl-b');
    await startStateOf(folder);
    assert.deepEqual(await bytesOf(folder), before);
  });
}
