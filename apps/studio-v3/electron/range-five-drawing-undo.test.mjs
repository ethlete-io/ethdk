import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { keptIn } from './fixtures/kept-state.mjs';
import { PICKS, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { goToState } from './state-steps.mjs';
import { keepState } from './states.mjs';

const drawingIn = async (t, one) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-v3-drawing-undo-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeSectionPick(folder, one);
  const { piece } = one;
  const component = `components/${piece}`;
  const drawing = `${component}/drawings/${piece}/${piece}`;
  const markupOf = (value) =>
    `<div data-drawing="${piece}"><span studio-component-${piece} text="${value}"></span></div>`;
  const cssOf = (value) => `:host { opacity: ${value}; }`;

  return {
    folder,
    source: `${component}/${piece}.drawings.html`,
    html: `${drawing}.html`,
    css: `${drawing}.css`,
    markupOf,
    cssOf,
    text: (path) => readFile(join(folder, path), 'utf8'),
    readDrawing: async () => {
      const state = await startStateOf(folder);
      assert.ok(state.page.components.find(({ id }) => id === piece).drawings.some(({ id }) => id === piece));
    },
  };
};

for (const one of PICKS) {
  test(`${one.name}: undo restores the stylesheet of a drawing named like its component`, async (t) => {
    const { folder, source, html, css, markupOf, cssOf, text, readDrawing } = await drawingIn(t, one);
    const write = (value) => writeFiles(folder, { [source]: markupOf(value), [css]: cssOf(value) });

    await write('0.5');
    await readDrawing();
    const back = await keptIn(t, folder);
    await write('0.8');
    await readDrawing();
    await back();
    await readDrawing();
    assert.match(await text(html), /0\.5/u);
    assert.equal(await text(css), cssOf('0.5'));
  });

  test(`${one.name}: undo and redo keep the stylesheet beside a drawings file the agent left broken`, async (t) => {
    const { folder, source, css, markupOf, cssOf, text, readDrawing } = await drawingIn(t, one);
    const broken = markupOf('0.8').replace('</span>', '');

    await writeFiles(folder, { [source]: markupOf('0.5'), [css]: cssOf('0.5') });
    await readDrawing();
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-kept-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const before = await keepState(dir, folder);
    await writeFiles(folder, { [source]: broken, [css]: cssOf('0.8') });
    const after = await keepState(dir, folder);
    await goToState(dir, folder, before.id);
    assert.equal(await text(source), markupOf('0.5'));
    assert.equal(await text(css), cssOf('0.5'));
    await goToState(dir, folder, after.id);
    assert.equal(await text(source), broken);
    assert.equal(await text(css), cssOf('0.8'));
  });
}
