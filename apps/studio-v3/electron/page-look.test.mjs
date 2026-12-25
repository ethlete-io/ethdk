import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { writeFiles } from './fixtures/section-pick.mjs';
import { canvasOf } from '../src/app/shell-canvas.ts';
import { lookErrorForAgentOf } from './page-look.mjs';
import { startStateOf } from './product-state.mjs';
import { roundFindingsOf } from './round-check.mjs';

const ICON = '<svg viewBox="0 0 24 24"><path d="M4 12h16" stroke="currentColor" fill="none"/></svg>';
const ROUND_DIR = 'pages/start/layouts-round-1';

const lookOf = (hexes, { heading, body, base, md, icons }) => ({
  colors: Object.fromEntries(
    ['primary', 'accent', 'background', 'surface', 'border', 'text', 'textMuted', 'success', 'warning', 'danger'].map(
      (key, index) => [key, `#${hexes.split(' ')[index]}`],
    ),
  ),
  typography: { heading: { font: heading, weight: 600 }, body: { font: body } },
  spacing: { base, steps: [1, 2, 3, 5, 8, 13, 20], radius: { sm: 0, md, lg: 24 } },
  icons,
});

const PAPER = lookOf('7a4a21 2f5d50 faf6ef f1e9dc d8c9b2 2a2018 6b5a48 2f7d4a a86a12 b3362d', {
  heading: 'Fraunces',
  body: 'Inter',
  base: 5,
  md: 2,
  icons: { set: 'drawn', name: 'Kerbe', style: 'grob geschnitten' },
});
const NIGHT = lookOf('38d6c4 ffb020 0b0f14 141b23 2a3644 eef3f7 9fb0c0 3ddc84 ffc53d ff5c5c', {
  heading: 'Inter',
  body: 'Inter',
  base: 4,
  md: 12,
  icons: { set: 'material-sharp' },
});

const PRODUCTS = { tischlerei: {}, leitstand: { base: '@ethlete/components' } };

const variantFiles = (id, { foundations, icons = [] }) => ({
  [`${ROUND_DIR}/${id}.json`]: JSON.stringify({
    name: `Entwurf ${id}`,
    why: 'Passt zur Aufgabe.',
    recommended: id === 'a',
    foundations,
  }),
  [`${ROUND_DIR}/${id}.html`]: `<main data-section="inhalt"><h1>Titel ${id}</h1>${icons.map((name) => `<studio-icon name="${name}"></studio-icon>`).join('')}</main>`,
  [`${ROUND_DIR}/${id}.css`]: '',
});

const folderOf = async (t, name, files) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-look-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, name);
  await writeFiles(root, { 'config.json': JSON.stringify({ products: { [name]: PRODUCTS[name] } }) });
  await writeFiles(folder, { 'product.json': JSON.stringify({ name }), ...files });

  return folder;
};

const idsOf = (state) => state.layoutRounds.flatMap(({ variants }) => variants.map(({ id }) => id));

for (const name of Object.keys(PRODUCTS)) {
  test(`${name}: each page variant of a round keeps the look it brings`, async (t) => {
    const folder = await folderOf(t, name, {
      ...variantFiles('a', { foundations: PAPER }),
      ...variantFiles('b', { foundations: NIGHT }),
      [`${ROUND_DIR}/icons/a/kelle.svg`]: ICON,
    });
    const state = await startStateOf(folder);
    assert.deepEqual(state.errors, []);
    const [a, b] = state.layoutRounds[0].variants.map(({ look }) => look);

    for (const [look, given, id] of [
      [a, PAPER, 'a'],
      [b, NIGHT, 'b'],
    ]) {
      const { primary, background, text } = given.colors;
      assert.deepEqual(look.direction, {
        id,
        name: `Entwurf ${id}`,
        why: 'Passt zur Aufgabe.',
        recommended: id === 'a',
        colors: { primary, background, text },
        fonts: { heading: given.typography.heading.font, body: given.typography.body.font },
        radius: given.spacing.radius.md,
      });
      assert.equal(look.foundations.farben.colors.danger, given.colors.danger);
      assert.equal(look.foundations.abstaende.base, given.spacing.base);
      assert.equal(look.foundations.icons.set, given.icons.set);
    }
    assert.deepEqual(Object.keys(state.iconSvgs[a.foundations.icons.svgKey]), ['kelle']);
    assert.ok(state.iconSvgs[b.foundations.icons.svgKey].search);
  });

  test(`${name}: a wrong value is an error of its variant with file and field, the others stay`, async (t) => {
    const folder = await folderOf(t, name, {
      ...variantFiles('a', { foundations: NIGHT }),
      ...variantFiles('b', { foundations: { ...NIGHT, colors: { ...NIGHT.colors, accent: 'rot' } } }),
      ...variantFiles('c', { foundations: { ...NIGHT, icons: { set: 'gibtsnicht' } } }),
      ...variantFiles('d', {}),
    });
    const state = await startStateOf(folder);
    assert.deepEqual(idsOf(state), ['a']);
    assert.equal(state.errors.length, 3);
    assert.match(state.errors[0], /layouts-round-1\/b\.json .*Entwurf b.*foundations\.colors.*accent/u);
    assert.match(state.errors[1], /layouts-round-1\/c\.json .*Entwurf c.*foundations\.icons.*"set"/u);
    assert.match(
      state.errors[2],
      /layouts-round-1\/d\.json .*Die Seite „Entwurf d“ hat noch kein eigenes Aussehen\.$/u,
    );
    assert.doesNotMatch(state.errors[2], /foundations/u);
    assert.match(lookErrorForAgentOf(state.errors[2]), /"foundations"/u);
  });

  test(`${name}: an icon is measured against the set of the variant's own look`, async (t) => {
    const folder = await folderOf(t, name, {
      ...variantFiles('a', { foundations: PAPER, icons: ['kelle', 'search'] }),
      ...variantFiles('b', { foundations: NIGHT, icons: ['search', 'kran', 'kelle'] }),
      [`${ROUND_DIR}/icons/a/kelle.svg`]: ICON,
      [`${ROUND_DIR}/icons/b/kran.svg`]: ICON,
    });
    const found = roundFindingsOf({ state: await startStateOf(folder) }).filter(({ rule }) => rule === 'unknown-icon');
    assert.deepEqual(
      found.map(({ text }) => /name="(.*?)".*zeichne (\S+)/u.exec(text).slice(1)),
      [
        ['search', `${ROUND_DIR}/icons/a/search.svg`],
        ['kelle', `${ROUND_DIR}/icons/b/kelle.svg`],
      ],
    );
  });

  test(`${name}: a round without a look opens as before, with and without foundations of the product`, async (t) => {
    const folder = await folderOf(t, name, { ...variantFiles('a', {}), ...variantFiles('b', {}) });
    const bare = await startStateOf(folder);
    assert.deepEqual([bare.errors, idsOf(bare)], [[], ['a', 'b']]);

    const old = JSON.parse(await readFile(new URL('./fixtures/round-1.json', import.meta.url), 'utf8'));
    const { directions } = old;
    const { adoptOption } = await import('./adopt.mjs');
    await writeFiles(folder, { 'start/round-1.json': JSON.stringify(old) });
    const id = directions.find(({ foundations }) => foundations.icons.set !== 'drawn').id;
    await adoptOption(folder, { step: 'richtung', round: 1, id, change: { id: 'p', text: 'x', pageId: 'start' } });
    await writeFiles(folder, {
      ...variantFiles('b', { foundations: NIGHT }),
      'pages/start/page.json': JSON.stringify({ name: 'Start', round: 1, id: 'a', free: true }),
      'pages/start/page.html': '<main data-section="inhalt"><h1>Titel</h1></main>',
      'pages/start/page.css': '',
    });
    const state = await startStateOf(folder);
    assert.deepEqual([state.errors, state.step, idsOf(state)], [[], 'startseite', ['a', 'b']]);
    assert.ok(state.page);
    assert.deepEqual(
      state.layoutRounds[0].variants.map(({ look }) => look !== null),
      [false, true],
    );
  });
}

test('a round whose pages bring looks shows before the product has any foundation, one without looks does not', async (t) => {
  const at = { step: 'startseite', roundSection: null, roundComponent: null, askedAt: null };
  const shownOf = async (foundations) => {
    const folder = await folderOf(t, 'tischlerei', {
      ...variantFiles('a', { foundations: foundations && PAPER }),
      ...variantFiles('b', { foundations: foundations && NIGHT }),
    });

    return canvasOf(await startStateOf(folder), at).rounds.flatMap(({ options }) => options);
  };
  const [a, b] = await shownOf(true);
  assert.equal(a.palette.background, PAPER.colors.background);
  assert.equal(b.palette.background, NIGHT.colors.background);
  assert.equal(b.typography.heading.font, 'Inter');
  assert.equal(a.spacing.base, 5);
  assert.ok(b.icons.svgs.search);
  assert.deepEqual(await shownOf(false), []);
});
