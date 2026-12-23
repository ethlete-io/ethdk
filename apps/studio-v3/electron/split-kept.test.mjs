import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { drawnContentSplitOf } from './split-content.mjs';
import { splitFilesOf } from './split-page.mjs';
import { splitOf } from './split-start-page.mjs';
import { tailwindPageOf } from './split-tailwind.mjs';

const card = (title) => `<article class="karte"><h3 class="titel">${title}</h3><p class="preis">12</p></article>`;
const pageOf = (id, titles, { weight = 600, rest = '' } = {}) => ({
  html: `<main><section data-section="${id}" data-name="Liste" class="liste">${titles.map(card).join('')}${rest}</section></main>`,
  css: `.liste { display: grid; }
.karte { display: flex; }
.karte:has(img) { color: red; }
.titel { font-weight: ${weight}; }
.preis { opacity: 0.5; }
.hinweis { opacity: 0.3; }`,
  source: null,
});
const productOf = async (t, isConverted) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-split-kept-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const page = pageOf('angebote', ['Tisch', 'Bank']);
  const { files } = splitOf(isConverted ? await tailwindPageOf(folder, page) : page);
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }

  return folder;
};
const componentsIn = (files) => Object.keys(files).filter((path) => path.startsWith('components/'));

for (const isConverted of [false, true]) {
  const kind = isConverted ? 'utilities' : 'plain css';

  test(`a further page takes a component with ${kind}, the rest of the page gets utilities`, async (t) => {
    const folder = await productOf(t, isConverted);
    const next = pageOf('auswahl', ['Regal', 'Hocker'], { rest: '<p class="hinweis">Nur <b>heute</b></p>' });
    const { files } = await drawnContentSplitOf(folder, 'auswahl', next, { taken: ['karte'] });
    const html = files['elements/auswahl/auswahl.html'];

    assert.deepEqual(componentsIn(files), []);
    assert.equal(html.match(/studio-component-karte/gu).length, 2);
    assert.match(html, /<p class="opacity-30">/u);
    assert.doesNotMatch(Object.values(files).join('\n'), /studioKept/u);
  });
}

test('a further page with another look leaves a component with plain css alone', async (t) => {
  const folder = await productOf(t, false);
  const next = pageOf('auswahl', ['Regal', 'Hocker'], { weight: 300 });
  const { files } = await drawnContentSplitOf(folder, 'auswahl', next, { taken: ['karte'] });

  assert.ok(componentsIn(files).length);
  assert.ok(componentsIn(files).every((path) => /^components\/baustein(?:-\d+)?\//u.test(path)));
});

for (const [product, set, member] of [
  ['shop', 'tages-angebote', 'tagesAngebote'],
  ['club', 'naechste-termine', 'naechsteTermine'],
]) {
  test(`${product}: a further page cuts a section whose loop reads a data set its class does not declare`, async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-split-kept-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    await mkdir(join(folder, 'data'));
    await writeFile(
      join(folder, `data/${set}.json`),
      JSON.stringify({ name: 'Liste', fields: { titel: 'Titel' }, rows: [{ titel: 'Eins' }, { titel: 'Zwei' }] }),
    );
    const { files } = await drawnContentSplitOf(
      folder,
      'auswahl',
      {
        html: `<main><section data-section="liste" data-name="Liste"><h2>Alle</h2><ul>@for (one of ${member}(); track one.titel) {<li><h3>{{ one.titel }}</h3><p>Mehr</p></li>}</ul></section></main>`,
        css: '',
        source: 'export class AuswahlPageComponent {}',
      },
      { taken: [] },
    );

    assert.match(Object.values(files).join('\n'), new RegExp(`of ${member}\\(\\)`, 'u'));
    assert.match(files['elements/liste/liste.html'], new RegExp(`of ${member}\\(\\)`, 'u'));
  });
}

for (const [product, set, member] of [
  ['shop', 'tages-angebote', 'tagesAngebote'],
  ['club', 'naechste-termine', 'naechsteTermine'],
]) {
  test(`${product}: a split component reads a data set by its own member where the page class holds the one Studio wrote`, () => {
    const { files } = splitFilesOf(
      {
        html: `<main><section data-section="liste" data-name="Liste"><ul>@for (one of ${member}(); track one.titel) {<li>{{ one.titel }}</li>}</ul></section></main>`,
        css: '',
        source: `export class Seite {\n  protected readonly ${member} = injectStudioRows('${set}');\n}`,
      },
      { sets: [set] },
    );

    assert.doesNotMatch(Object.values(files).join('\n'), /\binput\b|\[\w+\]=/u);
  });
}
