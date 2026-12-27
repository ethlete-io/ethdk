import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PRODUCTS as SPLIT_PRODUCTS, writeSplitPage } from './fixtures/split-page.mjs';
import { startStateOf } from './product-state.mjs';
import { productWatchOf } from './product-watch.mjs';
import { roundGaveUpLinesOf } from './turn-check.mjs';

const sectionOf = (inner) =>
  `<main><section data-section="liste" data-name="Liste"><h2>Liste</h2>${inner}</section></main>`;

const PRODUCTS = {
  werkstatt: {
    name: 'Werkzeugkarte',
    refused:
      '<article data-component="Werkzeugkarte" class="p-4"><h3>Hobel</h3><p>Regal 4</p>@let menge = 3; <p>{{ menge }}</p></article>',
    word: '`@let`',
    fine: '<article data-component="Werkzeugkarte" class="p-4"><h3>Hobel</h3><p>Regal 4</p><p>Frei</p></article>',
  },
  leitstand: {
    name: 'Torzeile',
    refused:
      '<button et-button type="button" data-component="Torzeile"><b>Tor 4</b><i>14:10</i><span>offen</span></button>',
    word: 'schlichtes Element',
    fine: '<div data-component="Torzeile" class="flex"><b>Tor 4</b></div>',
  },
};

for (const [product, { name, refused, word, fine }] of Object.entries(PRODUCTS)) {
  test(`${product}: a marked component that would stay markup reaches the agent, never the person`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-refused-marks-'));
    const folder = join(root, product);
    const dir = join(folder, 'pages', 'start', 'layouts-round-1');
    await mkdir(dir, { recursive: true });
    await writeFile(join(folder, 'product.json'), JSON.stringify({ name: product }));
    for (const [id, html] of Object.entries({ a: refused, b: fine })) {
      const variant = { name: `Entwurf ${id}`, why: 'Weil.', recommended: id === 'a', page: { name: 'Start' } };
      await writeFile(join(dir, `${id}.json`), JSON.stringify(variant));
      await writeFile(join(dir, `${id}.html`), sectionOf(html));
      await writeFile(join(dir, `${id}.css`), '');
    }
    let isDrawing = true;
    const watch = productWatchOf({
      run: { project: root, generation: 0 },
      emit: () => undefined,
      productFolderOf: (id) => join(root, id),
      stateOf: startStateOf,
      isWorkedOn: () => true,
      fanOutOf: () => ({ owns: () => isDrawing }),
    });
    t.after(async () => {
      await watch.clear();
      await rm(root, { recursive: true, force: true });
    });
    const state = await startStateOf(folder);
    assert.deepEqual(
      state.layoutRounds[0].variants.map(({ page }) => Boolean(page.free)),
      [true, true],
    );
    await watch.checkSplits(product, [state]);
    assert.deepEqual(watch.openRoundFindingsOf(product, state), [], 'the workers of the round get it while they draw');
    isDrawing = false;
    await watch.checkSplits(product, [state]);
    const open = watch.openRoundFindingsOf(product, state);

    assert.deepEqual(
      open.map(({ rule, variant }) => [rule, variant]),
      [['mark-not-split', 'Entwurf a']],
    );
    assert.ok(open[0].text.includes(`„${name}“`) && open[0].text.includes(word), open[0].text);
    assert.ok(!open[0].blocksPick);
    assert.deepEqual(roundGaveUpLinesOf(open), []);

    watch.releaseRoundFindings(product, [open[0].key]);
    await watch.checkSplits(product, [state]);
    assert.deepEqual(watch.openRoundFindingsOf(product, state), []);
  });
}

const SECTIONS = {
  shop: {
    section: 'regal',
    refused: '<article data-component="Teil"><h3>Eins</h3><p>Zwei</p>@let zahl = 3; <p>{{ zahl }}</p></article>',
    word: '`@let`',
  },
  club: {
    section: 'kalender',
    refused: '<button et-button type="button" data-component="Teil"><b>Eins</b><i>Zwei</i><span>Drei</span></button>',
    word: 'schlichtes Element',
  },
};

for (const { name, files, split } of SPLIT_PRODUCTS) {
  const { section, refused, word } = SECTIONS[name];

  test(`${name}: an open section round tells the agent what stays markup, and writes nothing`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-refused-section-'));
    const folder = join(root, name);
    const dir = `pages/start/${section}-round-1`;
    const fine = '<article data-component="Teil"><h3>Eins</h3><p>Zwei</p><p>Drei</p></article>';
    const round = Object.entries({ a: refused, b: fine }).flatMap(([id, html]) => [
      [`${dir}/${id}.json`, JSON.stringify({ name: `Entwurf ${id}`, why: 'Weil.', recommended: id === 'a' })],
      [`${dir}/${id}.html`, `<h2>Neu</h2>${html}`],
      [`${dir}/${id}.css`, ''],
    ]);
    await writeSplitPage(folder, { ...files, ...split, ...Object.fromEntries(round) });
    const watch = productWatchOf({
      run: { project: root, generation: 0 },
      emit: () => undefined,
      productFolderOf: (id) => join(root, id),
      stateOf: startStateOf,
      isWorkedOn: () => true,
      fanOutOf: () => undefined,
    });
    t.after(async () => {
      await watch.clear();
      await rm(root, { recursive: true, force: true });
    });
    const state = await startStateOf(folder);
    assert.deepEqual(
      state.sectionRounds[0].alternatives.map(({ free, unreadable }) => Boolean(free) && !unreadable),
      [true, true],
    );
    const page = await readFile(join(folder, 'pages/start/page.html'), 'utf8');
    await watch.checkSplits(name, [state]);
    const open = watch.openRoundFindingsOf(name, state);

    assert.deepEqual(
      open.filter(({ rule }) => rule === 'mark-not-split').map(({ variant }) => variant),
      ['Entwurf a'],
    );
    const [{ text, blocksPick }] = open.filter(({ rule }) => rule === 'mark-not-split');
    assert.ok(text.startsWith(`${dir}/a.html, Alternative`) && text.includes(word), text);
    assert.ok(!blocksPick);
    assert.equal(await readFile(join(folder, 'pages/start/page.html'), 'utf8'), page);
  });
}
