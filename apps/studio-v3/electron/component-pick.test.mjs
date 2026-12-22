import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption, markComponentAsked } from './adopt.mjs';
import { PICKS, writeComponentPick, writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { roundFindingsOf } from './round-check.mjs';
import { roundOfPath } from './round-starts.mjs';

for (const one of PICKS) {
  const { name, section, piece } = one;
  const opened = async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-component-pick-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    const { dir } = await writeComponentPick(product, one);

    return { product, dir, read: (path) => readFile(join(product, path), 'utf8') };
  };
  const pick = (product, id) =>
    adoptOption(product, { step: 'startseite', section: piece, component: true, round: 1, id, pageId: 'start' });

  test(`${name}: a component round shows its alternative at every place of the page`, async (t) => {
    const { product, dir, read } = await opened(t);
    const { sectionRounds, page } = await startStateOf(product);
    assert.deepEqual(
      sectionRounds.map((round) => [round.section, round.component, round.number]),
      [[piece, true, 1]],
    );
    assert.deepEqual(page.components.find(({ id }) => id === piece).elements.sort(), ['einzeln', section].sort());
    const byId = Object.fromEntries(sectionRounds[0].alternatives.map((one) => [one.id, one.component]));
    assert.equal(byId.nested.error, undefined);
    const shown = await read(`${dir}/nested.start.page.component.ts`);
    const around = await read(`${dir}/nested.element.${section}.page.component.ts`);
    for (const text of [shown, around]) assert.match(text, /from '\.\/nested\.component'/u);
    assert.match(shown, new RegExp(`from '\\./nested\\.element\\.${section}\\.page\\.component'`, 'u'));
    assert.match(around, new RegExp(`templateUrl: '\\.\\./\\.\\./\\.\\./elements/${section}/${section}\\.html'`, 'u'));
    assert.match(byId.silent.error, /die Seite übergibt "text"/u);
    assert.match(byId.itself.error, /enthält sich selbst/u);
  });

  test(`${name}: the pick changes the component alone, and a nested component stays one`, async (t) => {
    const { product, read } = await opened(t);
    const [page, element] = await Promise.all(
      ['pages/start/page.html', `elements/${section}/${section}.html`].map((path) => read(path)),
    );
    await assert.rejects(pick(product, 'silent'), /lässt sich nicht übernehmen/u);
    await pick(product, 'nested');
    assert.equal(await read('pages/start/page.html'), page);
    assert.equal(await read(`elements/${section}/${section}.html`), element);
    assert.match(await read(`components/${piece}/${piece}.html`), /<span studio-component-marke><\/span>/u);
    assert.match(await read(`components/${piece}/${piece}.component.ts`), /\.\.\/marke\/marke\.component/u);
    assert.match(await read(`components/${piece}/${piece}.css`), new RegExp(`:host\\(\\.${piece}\\)`, 'u'));
    assert.equal(existsSync(join(product, `components/${piece}/${piece}.split.json`)), false);
    const state = await startStateOf(product);
    assert.deepEqual([state.errors, state.sectionRounds, state.page.component.error], [[], [], undefined]);
    assert.deepEqual(state.settled, [{ kind: 'component', targetId: piece, number: 1 }]);
    assert.deepEqual(JSON.parse(await read(`components/${piece}/changes.json`)), { settledAt: { [piece]: 1 } });
  });

  test(`${name}: only a component the person named has a round`, async (t) => {
    const { product, dir } = await opened(t);
    await writeFiles(product, { [`components/${piece}/changes.json`]: '{}' });
    const before = await startStateOf(product);
    assert.deepEqual(before.sectionRounds, []);
    assert.match(before.errors.join('\n'), /Die Person hat die Komponente .* nicht genannt/u);
    await markComponentAsked(product, piece);
    const state = await startStateOf(product);
    assert.equal(state.sectionRounds.length, 1);
    assert.ok(roundFindingsOf({ state }).every(({ round }) => round === `component:${piece}:1`));
    assert.deepEqual(roundOfPath(`${dir}/nested.html`), {
      kind: 'section',
      pageId: null,
      number: 1,
      variantId: 'nested',
      target: piece,
      after: false,
      component: true,
    });
  });
}
