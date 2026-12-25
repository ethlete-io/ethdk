import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { INITIAL, reduce } from '../src/app/chat-reduce.ts';
import { adoptOption, undoChange } from './adopt.mjs';
import { directionRoundOf } from './directions.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { ICON_NAMES } from './icons.mjs';
import { startStateOf, stepOf } from './product-state.mjs';
import { themesIn } from './product-themes.mjs';

const LOGO = await readFile(new URL('./fixtures/logo-round-1-a.svg', import.meta.url), 'utf8');
const LOGO_SMALL = await readFile(new URL('./fixtures/logo-round-1-a-small.svg', import.meta.url), 'utf8');
const LOGO_ROUND = await readFile(new URL('./fixtures/logo-round-1.json', import.meta.url), 'utf8');
const ICON = '<svg viewBox="0 0 24 24"><path d="M4 12h16" stroke="currentColor" fill="none"/></svg>';

const colorsOf = (hexes) =>
  Object.fromEntries(
    ['primary', 'accent', 'background', 'surface', 'border', 'text', 'textMuted', 'success', 'warning', 'danger'].map(
      (key, index) => [key, `#${hexes[index]}`],
    ),
  );

const PRODUCTS = {
  tischlerei: {
    base: null,
    colors: colorsOf([
      '7a4a21',
      '2f5d50',
      'faf6ef',
      'f1e9dc',
      'd8c9b2',
      '2a2018',
      '6b5a48',
      '2f7d4a',
      'a86a12',
      'b3362d',
    ]),
    typography: { heading: { font: 'Fraunces', weight: 600 }, body: { font: 'Inter' } },
    spacing: { base: 5, steps: [1, 2, 3, 5, 8, 13, 20], radius: { sm: 0, md: 2, lg: 4 } },
    icons: { set: 'drawn', name: 'Kerbe', style: 'grob geschnitten' },
  },
  leitstand: {
    base: '@ethlete/components',
    colors: {
      ...colorsOf(['38d6c4', 'ffb020', '0b0f14', '141b23', '2a3644', 'eef3f7', '9fb0c0', '3ddc84', 'ffc53d', 'ff5c5c']),
      material: { alpha: 0.6, blur: 12, edge: 0.2 },
    },
    typography: { heading: { font: 'Inter', weight: 700 }, body: { font: 'Inter' } },
    spacing: { base: 4, steps: [1, 2, 3, 4, 6, 8, 12], radius: { sm: 6, md: 12, lg: 20 } },
    icons: { set: 'material-sharp' },
  },
};

const directionOf = (id, { colors, typography, spacing, icons }) => ({
  id,
  name: `Richtung ${id}`,
  why: 'Passt zur Aufgabe.',
  sample: { brand: 'Marke' },
  foundations: { colors, typography, spacing, icons },
});

const roundOf = (product) => ({
  replies: ['Ruhiger'],
  directions: [
    directionOf('a', product),
    directionOf('b', { ...product, colors: { ...product.colors, primary: '#123456' } }),
  ],
});

const folderOf = async (t, name) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-direction-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, name);
  const { base } = PRODUCTS[name];
  await writeFiles(root, { 'config.json': JSON.stringify({ products: { [name]: base ? { base } : {} } }) });
  await writeFiles(folder, {
    'product.json': JSON.stringify({ name }),
    'start/round-1.json': JSON.stringify(roundOf(PRODUCTS[name])),
    ...Object.fromEntries(
      ['a', 'b'].flatMap((id) => ICON_NAMES.map((icon) => [`start/icons-round-direction-1/${id}/${icon}.svg`, ICON])),
    ),
  });

  return folder;
};

const filesIn = async (folder) =>
  (await readdir(folder, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .filter((path) => !/^start\/(?:chat\.json|undo\/|adopted\.json)/u.test(path))
    .sort();

const pick = (folder, step, id = 'a') =>
  adoptOption(folder, { step, round: 1, id, change: { id: `pick-${step}`, text: 'Übernommen.', pageId: 'start' } });

for (const [name, product] of Object.entries(PRODUCTS)) {
  test(`${name}: one pick of a direction sets its four foundations, one undo takes all of it back`, async (t) => {
    const folder = await folderOf(t, name);
    const before = await filesIn(folder);
    await pick(folder, 'richtung');
    const state = await startStateOf(folder);
    const jsonIn = async (path) => JSON.parse(await readFile(join(folder, path), 'utf8'));

    assert.deepEqual(state.errors, []);
    assert.equal((await jsonIn('start/direction.json')).foundations, undefined);
    const colors = { ...state.colors?.colors };
    delete colors.themes;
    assert.deepEqual(colors, product.colors);
    assert.equal(state.typography.heading.font, product.typography.heading.font);
    assert.equal(state.typography.heading.weight, product.typography.heading.weight);
    assert.equal(state.typography.body.font, product.typography.body.font);
    const { base, steps, radius } = state.spacing;
    assert.deepEqual({ base, steps, radius }, product.spacing);
    assert.equal(state.icons.set, product.icons.set);
    assert.deepEqual([...state.icons.icons].sort(), [...ICON_NAMES].sort());
    assert.deepEqual(
      [state.colors, state.typography, state.spacing, state.icons].map(({ round }) => round),
      [0, 0, 0, 0],
    );
    assert.equal(state.adopted.radius, product.spacing.radius.md);

    await undoChange(folder, state.undoId);
    assert.deepEqual(await filesIn(folder), before);
    assert.equal((await startStateOf(folder)).adopted, null);
  });

  test(`${name}: after the direction comes the logo, then the start page; the undo leads back to the direction`, async (t) => {
    const folder = await folderOf(t, name);
    await writeFiles(folder, {
      'start/questions.json': JSON.stringify({ step: 'richtung', questions: [] }),
      'start/logo-round-1.json': LOGO_ROUND,
      'start/logo-round-1-a.svg': LOGO,
      'start/logo-round-1-a-small.svg': LOGO_SMALL,
    });
    await mkdir(join(folder, 'pages/start'), { recursive: true });
    const steps = async () => [await stepOf(folder), (await startStateOf(folder)).step];
    await pick(folder, 'richtung');
    assert.deepEqual(await steps(), ['logo', 'logo']);
    await pick(folder, 'logo');
    assert.deepEqual(await steps(), ['startseite', 'startseite']);
    await undoChange(folder, 'pick-richtung');
    assert.deepEqual(await steps(), ['richtung', 'richtung']);
  });

  test(`${name}: after the undo of the direction the window stands on the direction again, also when it is opened anew`, async (t) => {
    const folder = await folderOf(t, name);
    const key = name;
    const opened = async () => ({ key, type: 'open', productId: name, step: await stepOf(folder) });
    const shown = async () => ({ key, type: 'start', ...(await startStateOf(folder)) });
    const stepAfter = (...actions) => actions.reduce(reduce, INITIAL).chats[key].step;
    const actions = [await opened(), await shown()];
    assert.equal(stepAfter(...actions), 'richtung');
    await pick(folder, 'richtung');
    await writeFiles(folder, { 'start/questions.json': JSON.stringify({ step: 'logo', questions: [] }) });
    actions.push(await shown());
    assert.equal(stepAfter(...actions), 'logo');
    await undoChange(folder, 'pick-richtung');
    assert.equal(stepAfter(...actions, await shown()), 'richtung');
    assert.equal(stepAfter(await opened(), await shown()), 'richtung');
  });

  test(`${name}: a value a direction lacks is an error of its round`, () => {
    for (const part of ['colors', 'typography', 'spacing', 'icons']) {
      const round = roundOf(product);
      delete round.directions[1].foundations[part];
      assert.throws(
        () => directionRoundOf(JSON.stringify(round), 1),
        new RegExp(`Richtung 2\\.foundations\\.${part}`, 'u'),
      );
    }
  });
}

test('with the SDK base another direction picked later sets the themes of its own colours', async (t) => {
  const folder = await folderOf(t, 'leitstand');
  const themes = async () => themesIn(await readFile(join(folder, 'foundations/colors/themes.ts'), 'utf8'));
  await pick(folder, 'richtung');
  const first = await themes();
  await pick(folder, 'richtung', 'b');
  assert.notDeepEqual(await themes(), first);
  assert.equal((await startStateOf(folder)).colors.colors.primary, '#123456');
});
