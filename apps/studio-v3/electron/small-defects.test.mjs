import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ICONS_DIR, iconFilesOf } from './icons.mjs';
import { startStateOf } from './product-state.mjs';
import { freeRoundFixture } from './fixtures/layout-round.mjs';

test('a layout round of free pages before any pick shows and keeps the adopted card icons loaded', async () => {
  const root = await mkdtemp(join(tmpdir(), 'b1899-icons-'));
  try {
    const folder = join(root, '.ethlete', 'design', 'tomflix');
    await mkdir(join(folder, 'pages', 'start'), { recursive: true });
    await mkdir(join(folder, 'foundations', 'icons'), { recursive: true });
    await writeFile(join(folder, 'product.json'), JSON.stringify({ name: 'Tomflix' }));
    await writeFile(
      join(folder, 'foundations', 'icons', 'icons.json'),
      JSON.stringify({ round: 1, id: 'phosphor-light', set: 'phosphor-light', cardIcons: ['leaf', 'heart', 'shield'] }),
    );
    await mkdir(join(folder, 'assets', 'icons'), { recursive: true });
    for (const { from, to } of iconFilesOf('phosphor-light')) {
      await copyFile(new URL(from, ICONS_DIR), join(folder, 'assets', 'icons', to));
    }
    await mkdir(join(folder, 'pages', 'start', 'layouts-round-1'));
    for (const { id, text, html, css } of freeRoundFixture('tomflix-free-round')) {
      const file = (ext) => join(folder, 'pages', 'start', 'layouts-round-1', `${id}.${ext}`);
      await writeFile(file('json'), text);
      await writeFile(file('html'), html);
      await writeFile(file('css'), css);
    }

    const state = await startStateOf(folder);

    assert.equal(state.layoutRounds[0].variants.length, 3);
    assert.deepEqual(state.errors, []);
    for (const name of ['leaf', 'heart', 'shield']) assert.ok(state.iconSvgs['phosphor-light']?.[name], name);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a free-page variant shows only once its html, css and json are all written; an empty css counts as written; a missing file is reported (B1977, B1986)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'b1977-'));
  try {
    const folder = join(root, '.ethlete', 'design', 'tomflix');
    const round = join(folder, 'pages', 'start', 'layouts-round-1');
    await mkdir(round, { recursive: true });
    await writeFile(join(folder, 'product.json'), JSON.stringify({ name: 'Tomflix' }));
    const json = (name) => JSON.stringify({ name, why: 'warum' });
    const html = (id) => `<main data-section="${id}"><p>${id}</p></main>`;
    await writeFile(join(round, 'fertig.json'), json('Fertig'));
    await writeFile(join(round, 'fertig.html'), html('fertig'));
    await writeFile(join(round, 'fertig.css'), '');
    await writeFile(join(round, 'ohne-css.json'), json('Ohne CSS'));
    await writeFile(join(round, 'ohne-css.html'), html('ohne-css'));
    await writeFile(join(round, 'ohne-html.json'), json('Ohne HTML'));
    await writeFile(join(round, 'ohne-html.css'), 'p { color: red; }');
    await writeFile(join(round, 'ohne-json.html'), html('ohne-json'));
    await writeFile(join(round, 'ohne-json.css'), '');

    const state = await startStateOf(folder);

    assert.deepEqual(
      state.layoutRounds[0].variants.map((variant) => variant.id),
      ['fertig'],
    );
    assert.deepEqual(state.errors, [
      'pages/start/layouts-round-1/ohne-css.css ist ungültig: Die CSS-Datei fehlt',
      'pages/start/layouts-round-1/ohne-html.html ist ungültig: Die HTML-Datei fehlt oder ist leer',
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
