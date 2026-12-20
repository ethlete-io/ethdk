import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  freeAssetPathOf,
  freeAssetPathsOf,
  freePageAtViewportOf,
  freePageDocumentOf,
  freePageWithAssetUrlsOf,
} from '../src/app/free-page.ts';
import { boardOf } from '../src/app/explorer-tree.ts';
import { freePageOf, layoutVariantOf, pageIconsOf, partRefsOf } from './page.mjs';
import { dataSetsOf } from './data-sets.mjs';
import { imagesOf } from './images.mjs';
import { usedByOf } from './parts.mjs';

const HTML = `<!-- Kopf -->
<header data-section="kopf"><nav><a data-section="innen" href="#">Start</a></nav></header>
<div class="huelle">
  <main data-section="regale"><section data-section="reihe-1">Eins</section></main>
</div>
<footer data-section="fuss" >Fuss</footer>
`;

test('a free page keeps its html and css as written and takes the outermost data-section elements as sections', () => {
  const css = 'main { display: grid; }\r\n.x{}';
  const page = freePageOf({ html: HTML, css });

  assert.equal(page.free.html, HTML);
  assert.equal(page.free.css, css);
  assert.equal(page.name, 'Startseite');
  assert.deepEqual(page.sections, [
    { id: 'kopf', name: 'kopf' },
    { id: 'regale', name: 'regale' },
    { id: 'fuss', name: 'fuss' },
  ]);
  assert.deepEqual(page.replies, []);
  assert.equal(freePageOf({ html: HTML }).free.css, '');
});

test('a free page without html, without a section, or with a bad or repeated section id is refused in German', () => {
  assert.throws(() => freePageOf({ html: null, css: '' }), /Die HTML-Datei fehlt/u);
  assert.throws(() => freePageOf({ html: '  \n' }), /Die HTML-Datei ist leer/u);
  assert.throws(() => freePageOf({ html: '<main>x</main>' }), /Kein Teil der Seite trägt data-section/u);
  assert.throws(() => freePageOf({ html: '<main data-section="Kopf Teil">x</main>' }), /"Kopf Teil" ist keine id/u);
  assert.throws(
    () => freePageOf({ html: '<p data-section="a">1</p><p data-section="a">2</p>' }),
    /data-section="a" steht mehrmals/u,
  );
  assert.throws(
    () => layoutVariantOf(JSON.stringify({ name: 'Eins', why: 'w' }), 'eins', { html: '<p>x</p>', css: '' }),
    /^Error: eins\.html: Kein Teil/u,
  );
});

test('every reader of section markup skips a free page instead of crashing on it', () => {
  const page = freePageOf({ html: HTML, css: '' });

  assert.deepEqual(pageIconsOf(page), []);
  assert.deepEqual(partRefsOf(page), []);
  assert.deepEqual(imagesOf([{ id: 'start', name: 'Startseite', page }]), []);
  assert.deepEqual(dataSetsOf([{ id: 'start', name: 'Startseite', page }], {}), []);
  assert.deepEqual(usedByOf(page, 'knopf', {}), []);
  const part = {
    id: 'knopf',
    kind: 'button',
    appearance: {},
    inherited: false,
    planned: [],
    usedBy: [{ sectionId: 'kopf' }],
  };
  const [entry] = boardOf({ parts: [part], partRounds: [], page, base: 'none' });
  assert.equal(entry.preview, null);
});

test('asset refs resolve to product paths under assets/, anything else stays out', () => {
  assert.equal(freeAssetPathOf('assets/images/a.png'), 'assets/images/a.png');
  assert.equal(freeAssetPathOf(' ./assets/a.svg?v=2#x '), 'assets/a.svg');
  assert.equal(freeAssetPathOf('../../assets/a.svg'), 'assets/a.svg');
  assert.equal(freeAssetPathOf('/assets/images/a.webp'), 'assets/images/a.webp');
  for (const ref of [
    'assets/../start/brief.json',
    'https://example.com/assets/a.png',
    'data:image/png;base64,x',
    'a.png',
  ]) {
    assert.equal(freeAssetPathOf(ref), null, ref);
  }
});

test('the render swaps every known asset for its data URL and leaves the stored files and unknown refs alone', () => {
  const files = {
    html: `<img src="assets/a.png" alt=""><img src='./assets/fehlt.png'><picture><source srcset="assets/a.png 1x, assets/b.webp 2x"></picture><video poster="assets/b.webp"></video><div style="background: url(assets/a.png)"></div>`,
    css: `.x { background: url("/assets/b.webp"); } .y { background: url(assets/fehlt.png); }`,
  };
  const before = structuredClone(files);
  const urls = { 'assets/a.png': 'data:image/png;base64,QQ==', 'assets/b.webp': 'data:image/webp;base64,Qg==' };

  assert.deepEqual(freeAssetPathsOf(files), ['assets/a.png', 'assets/fehlt.png', 'assets/b.webp']);
  assert.deepEqual(freePageWithAssetUrlsOf(files, urls), {
    html: `<img src="data:image/png;base64,QQ==" alt=""><img src='./assets/fehlt.png'><picture><source srcset="data:image/png;base64,QQ== 1x, data:image/webp;base64,Qg== 2x"></picture><video poster="data:image/webp;base64,Qg=="></video><div style="background: url(data:image/png;base64,QQ==)"></div>`,
    css: `.x { background: url("data:image/webp;base64,Qg=="); } .y { background: url(assets/fehlt.png); }`,
  });
  assert.deepEqual(files, before);
});

test('freePageAtViewportOf turns viewport heights in css and style attributes into px of the nominal screen', () => {
  const page = {
    html: '<section data-section="held" style="min-height: 50svh">100vh im Text</section>',
    css: '.held { min-height: 100vh; margin-top: -10dvh; width: 50vmin; } .x-2 { height: .5lvh; width: 100vw; }',
  };
  const out = freePageAtViewportOf(page, { width: 390, height: 844 });

  assert.equal(out.html, '<section data-section="held" style="min-height: 422px">100vh im Text</section>');
  assert.equal(
    out.css,
    '.held { min-height: 844px; margin-top: -84.4px; width: 195px; } .x-2 { height: 4.22px; width: 100vw; }',
  );
  assert.equal(page.css.includes('100vh'), true);
});

test('freePageDocumentOf puts fonts, the foundations on :root, the css and the html into one document', () => {
  const doc = freePageDocumentOf(
    { html: '<main data-section="a"></main>', css: 'main { color: red; } </style><script>' },
    { rootStyle: { '--et-surface-background': 'rgb(0 0 0)' }, fontFaces: '@font-face { font-family: X; }' },
  );

  assert.match(doc, /^<!doctype html>/u);
  assert.match(doc, /:root \{ scrollbar-width: none; --et-surface-background: rgb\(0 0 0\); \}/u);
  assert.match(doc, /<body><main data-section="a"><\/main><\/body>/u);
  assert.equal(doc.includes('</style><script>'), false);
});
