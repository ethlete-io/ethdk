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

test('a class of the page itself is declared beside other markup only where a utility has its name', async (t) => {
  const { files } = splitOf(
    await tailwindPageOf(await productOf(t), {
      html: '<header class="kopf flex" data-section="kopf"><b>Eins</b></header>\n<p>Zwei</p>',
      css: '.kopf:has(img) { color: red; } .flex:has(img) { background: blue; }',
      source: null,
    }),
  );

  assert.match(files['elements/kopf/kopf.css'], /:host\(\.kopf:has\(img\)\)/u);
  assert.equal(files['pages/start/page.css'], ':where(.flex) {}');
});

test('a section alone keeps a name that only the css of another Baustein or of the page reads', async (t) => {
  const folder = await productOf(t);
  for (const [path, text] of [
    ['elements/liste/liste.css', ':host-context(.filter:has(.eng:checked)) td { padding: 2px; }'],
    ['pages/start/page.css', '.offen ~ main { color: red; }'],
    ['pages/start/liste-round-1/a.css', '.alt { color: red; }'],
  ]) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }
  const { html } = await tailwindSectionOf(folder, {
    tag: 'header',
    html: '<input class="eng"><b class="offen alt">a</b>',
    css: '',
    source: 'export class Kopf {}',
  });

  assert.equal(html, '<input class="eng"><b class="offen">a</b>');
});

test('a section alone keeps only the names that a Baustein reads outside its own markup', async (t) => {
  const folder = await productOf(t);
  const path = join(folder, 'components/karte/karte.css');
  await mkdir(dirname(path), { recursive: true });
  await writeFile(
    path,
    ':host(.karte) { color: red; } .titel:hover .text { color: red; } .offen ~ :host(.karte) { color: red; } :host(.karte:has(.eng:checked)) { color: red; } :host-context(.weit:not(.zu)) b { color: red; }',
  );
  const { html } = await tailwindSectionOf(folder, {
    tag: 'section',
    html: '<p class="karte"><b class="titel text">a</b><i class="offen eng weit zu">b</i></p>',
    css: '',
    source: 'export class Liste {}',
  });

  assert.equal(html, '<p><b>a</b><i class="offen eng weit zu">b</i></p>');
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

const layer = (mark) => `<i data-component="${mark}" class="layer"></i>`;
const layered = (css) => ({
  html: `<main>${['oben', 'unten'].map((one) => `<section data-section="${one}" data-name="${one}">${layer('Schicht')}${layer('Rand')}<p>${one}</p></section>`).join('')}</main>`,
  css,
  source: null,
});
const textOf = (files, ending) =>
  Object.entries(files)
    .filter(([path]) => path.endsWith(ending))
    .map(([, text]) => text)
    .join('\n');

test('a rule that selects by a component mark still finds its elements after the pick', async (t) => {
  const css = "[data-component='Schicht'] { mask-image: linear-gradient(red, transparent); }";
  const { files } = splitOf(await tailwindPageOf(await productOf(t), layered(css)));
  const html = textOf(files, '.html');

  assert.equal(html.match(/data-look="Schicht"/gu)?.length, 2);
  assert.doesNotMatch(html, /data-component|data-look="Rand"/u);
  assert.match(textOf(files, '.css'), /\[data-look='Schicht'\]/u);
  assert.doesNotMatch(textOf(files, '.css'), /data-component/u);
});

test('a rule for every mark, or for a part of its name, and a utility that reads one keep their elements too', async (t) => {
  const folder = await productOf(t);
  for (const css of ['p + [data-component] { color: red; }', '[data-component^="Sch"] { color: red; }']) {
    const page = await tailwindPageOf(folder, layered(css));
    assert.equal(page.html.match(/data-look="(?:Schicht|Rand)"/gu)?.length, 4, css);
  }
  const html = '<div class="[&_[data-component=Rand]]:hidden data-[look=x]:flex"><i data-component="Rand"></i></div>';
  const page = await tailwindPageOf(folder, { html, css: '', source: null });
  assert.match(page.html, /data-look-2=(?:"|)?Rand/u);
  assert.match(page.html, /<i data-component="Rand" data-look-2="Rand">/u);
});

test('a section picked alone keeps the elements a rule finds by their mark', async (t) => {
  const css = '[data-component="Schicht"]::before { content: "x"; }';
  const section = { tag: 'section', html: layer('Schicht') + layer('Rand'), css, source: '' };
  const next = await tailwindSectionOf(await productOf(t), section);

  assert.match(next.html, /data-component="Schicht" data-look="Schicht"/u);
  assert.doesNotMatch(next.html, /data-look="Rand"/u);
  assert.match(next.css, /\[data-look="Schicht"\]::before/u);
});
