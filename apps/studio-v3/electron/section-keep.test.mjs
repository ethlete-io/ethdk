import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption, undoChange } from './adopt.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { splitOf } from './split-start-page.mjs';
import { tailwindPageOf } from './split-tailwind.mjs';

const PRODUCTS = [
  {
    name: 'shop',
    tag: 'nav',
    piece: 'a',
    area: 'Wegweiser',
    id: 'wegweiser',
    words: ['Tische', 'Bänke', 'Regale', 'Suche'],
  },
  {
    name: 'club',
    tag: 'ul',
    piece: 'li',
    area: 'Übersicht',
    id: 'uebersicht',
    words: ['Training', 'Spiele', 'Halle', 'Kontakt'],
  },
];

for (const { name, tag, piece, area, id, words } of PRODUCTS) {
  const css = `.reihe { display: flex; } .punkt { color: teal; } .punkt.jetzt { font-weight: 600; }`;
  const inside = (list) =>
    list.map((word, at) => `<${piece} class="punkt${at ? '' : ' jetzt'}">${word}</${piece}>`).join('');
  const drawn = (list, mark = '', look = 'reihe') => `<${tag}${mark} class="${look}">${inside(list)}</${tag}>`;
  const mark = ` data-component="${area}"`;
  const placed = `<${tag} studio-component-${id} class="reihe"></${tag}>`;
  const bar = (key, extra) =>
    `<section data-section="${key}" data-name="${key}"><p>Kopf</p>${drawn(words, mark)}${extra}<p>Ende</p></section>`;

  const pickOf = async (t, html, { isShared = false } = {}) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-section-keep-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    const page = `<main>${bar('oben', '')}${isShared ? bar('unten', '<b>Mehr</b>') : '<section data-section="unten" data-name="unten"><p>Rest</p></section>'}</main>`;
    const round = 'pages/start/oben-round-1/a';
    await writeFiles(product, {
      ...splitOf(await tailwindPageOf(product, { html: page, css, source: null })).files,
      'pages/start/changes.json': JSON.stringify({ asked: ['oben'] }),
      [`${round}.json`]: JSON.stringify({ name: 'A', why: 'Weil.', recommended: true }),
      [`${round}.html`]: `<p>Neuer Kopf</p>${html}<p>Ende</p>`,
      [`${round}.css`]: css,
    });
    const before = await readFile(join(product, `components/${id}/${id}.html`), 'utf8');
    assert.deepEqual((await startStateOf(product)).errors, []);
    await adoptOption(product, {
      step: 'startseite',
      section: 'oben',
      round: 1,
      id: 'a',
      pageId: 'start',
      change: { id: 'c1' },
    });
    const state = await startStateOf(product);
    assert.deepEqual([state.errors, state.page.component.error], [[], undefined]);
    const htmlOf = (path) => readFile(join(product, `${path}.html`), 'utf8');
    const own = await htmlOf('elements/oben/oben');

    return {
      product,
      ids: [...own.matchAll(/ studio-component-([\w-]+)/gu)].map(([, one]) => one),
      isThere: existsSync(join(product, `components/${id}`)),
      isSame: existsSync(join(product, `components/${id}`)) && (await htmlOf(`components/${id}/${id}`)) === before,
      other: isShared ? await htmlOf('elements/unten/unten') : '',
    };
  };

  for (const [how, html] of [
    ['as its tag', placed],
    ['written out as it was', drawn(words)],
  ])
    test(`${name}: a component the change leaves alone stays, ${how}`, async (t) => {
      const { ids, isSame } = await pickOf(t, html, { isShared: true });
      assert.deepEqual([ids, isSame], [[id], true]);
    });

  for (const [how, own, look = 'reihe weit'] of [
    ['marked', mark],
    ['not marked', ''],
    ['not marked and with another first class', '', 'weit reihe'],
  ])
    test(`${name}: a component changed in one place is still a component, ${how}, its other place as before`, async (t) => {
      const { ids, other } = await pickOf(t, drawn(words.slice(0, 3), own, look), { isShared: true });
      assert.equal(ids.length, 1);
      assert.match(other, new RegExp(` studio-component-${id}[ >]`, 'u'));
    });

  test(`${name}: a component no page uses any more goes with the change`, async (t) => {
    const { product, ids, isThere } = await pickOf(t, '<h2>Ganz anders</h2>');
    assert.deepEqual([ids, isThere], [[], false]);
    await undoChange(product, 'c1');
    assert.ok(existsSync(join(product, `components/${id}/${id}.html`)));
  });
}
