import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { contentSplitOf } from './split-content.mjs';
import { finishedSplitOf, splitOf } from './split-start-page.mjs';
import { tailwindPageOf, tailwindSectionOf } from './split-tailwind.mjs';

const productOf = async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-split-tailwind-'));
  t.after(() => rm(folder, { recursive: true, force: true }));

  return folder;
};
const card = (title, state = '') =>
  `<article class="karte${state}"><h3 class="titel">${title}</h3><p class="preis">12</p></article>`;
const pageOf = (id, ...cards) => ({
  html: `<main><section data-section="${id}" data-name="Angebote" class="angebote">${cards.join('')}</section></main>`,
  css: `.angebote { display: grid; }
.karte { display: flex; }
.karte:has(img) { color: red; }
.titel { font-weight: 600; }
.preis { opacity: 0.5; }`,
  source: null,
});
const sheetsOf = (files) => Object.keys(files).filter((path) => path.endsWith('.css'));

test('a converted page keeps the Bausteine and their names, without the class names nothing reads', async (t) => {
  const page = pageOf('angebote', card('Tisch'), card('Bank'), card('Stuhl'));
  const plain = splitOf(page);
  const split = splitOf(await tailwindPageOf(await productOf(t), page));
  const own = (files) => Object.keys(files).filter((path) => path.endsWith('.html'));

  assert.deepEqual(own(split.files), own(plain.files));
  const { 'components/karte/karte.html': html, 'components/karte/karte.css': css } = split.files;
  assert.match(html, /class="font-semibold"/u);
  assert.doesNotMatch(html, /class="[^"]*(?:titel|preis)/u);
  assert.match(css, /:has\(img\)/u);
  assert.doesNotMatch(css, /titel|preis/u);
  assert.ok(sheetsOf(split.files).every((path) => split.files[path].trim() || path === 'pages/start/page.css'));

  const { files } = finishedSplitOf(split, { names: { 'components/karte': 'Möbel' } });
  assert.equal(files['components/moebel/moebel.html'], html);
});

test('a further page takes a converted component of the product', async (t) => {
  const folder = await productOf(t);
  const start = splitOf(await tailwindPageOf(folder, pageOf('angebote', card('Tisch'), card('Bank'))));
  for (const [path, text] of Object.entries(start.files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }
  const next = await tailwindPageOf(folder, pageOf('auswahl', card('Regal'), card('Hocker')));
  const files = contentSplitOf(folder, 'auswahl', next, { taken: ['karte'] });

  assert.deepEqual(
    Object.keys(files).filter((path) => path.startsWith('components/')),
    [],
  );
  assert.equal(files['elements/auswahl/auswahl.html'].match(/studio-component-karte/gu).length, 2);
});

test('a name that a script, a binding or a state variant reads stays', async (t) => {
  const { html } = await tailwindPageOf(await productOf(t), {
    html: `<div class="alt"><b class="offen">a</b><i class="is-rot">b</i><u class="wahl [&.wahl]:flex">c</u></div>`,
    css: '',
    source: `class Page { a = 'offen'; b = (c) => 'is-' + c; }`,
  });

  assert.equal(html, `<div><b class="offen">a</b><i class="is-rot">b</i><u class="wahl [&.wahl]:flex">c</u></div>`);
});

test('a section alone keeps the rules for its own tag and what beats them', async (t) => {
  const { html, css } = await tailwindSectionOf(await productOf(t), {
    tag: 'section',
    attributes: ' class="buehne"',
    html: '<p class="text gross">a</p><b class="zahl">1</b>',
    css: ':host { display: grid; }\n:host p { opacity: 1; }\n.text.gross { opacity: 0.5; }\n.zahl { opacity: 0.5; }',
    source: null,
  });

  assert.match(css, /:host \{ display: grid; \}/u);
  assert.match(css, /:host p \{/u);
  assert.match(css, /\n\.text\.gross/u);
  assert.equal(html, '<p class="text gross">a</p><b class="opacity-50">1</b>');
});

test('a utility is written with the names of the theme, once', async (t) => {
  const folder = await productOf(t);
  await mkdir(join(folder, 'foundations'));
  await writeFile(join(folder, 'foundations', 'spacing.css'), ':root { --et-spacing: 4px; }');
  const { html } = await tailwindPageOf(folder, {
    html: '<p class="px-[8px] py-[12px] pt-[12px]">a</p>',
    css: '',
    source: null,
  });

  assert.equal(html, '<p class="px-2 py-3">a</p>');
});
