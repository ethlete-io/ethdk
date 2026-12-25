import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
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
