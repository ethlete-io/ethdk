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
import { fileURLToPath } from 'node:url';
import { adoptOption, dropSection, moveSection } from './adopt.mjs';
import {
  FREE_PAGES_REFUSAL,
  FREE_SECTION_REFUSAL,
  frameOf,
  freePageOf,
  layoutVariantOf,
  pageIconsOf,
  pageOf,
  partRefsOf,
} from './page.mjs';
import { startStateOf } from './product-state.mjs';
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

test('freePageDocumentOf gives the page a 10px root that its own root rule may override', () => {
  const doc = freePageDocumentOf(
    { html: '<p></p>', css: 'html { font-size: 100%; }' },
    { rootStyle: {}, fontFaces: '' },
  );

  assert.ok(doc.indexOf('html { font-size: 62.5%; }') < doc.indexOf('html { font-size: 100%; }'));
});

test('a free page renders rem on a 10px root unless it sets its own root size', async (t) => {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const sizeOf = async (css) => {
    await page.setContent(
      freePageDocumentOf(
        { html: '<p>x</p>', css: `p { font-size: 1.4rem; } ${css}` },
        { rootStyle: {}, fontFaces: '' },
      ),
    );

    return page.evaluate(() => getComputedStyle(document.querySelector('p')).fontSize);
  };

  assert.equal(await sizeOf(''), '14px');
  assert.equal(await sizeOf('html { font-size: 100%; }'), '22.4px');
});

const adoptedFreeProductOf = async () => {
  const { cp, mkdtemp, readFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'studio-free-adopt-'));
  await cp(fileURLToPath(new URL('./fixtures/cases/test-3', import.meta.url)), dir, { recursive: true });
  const folder = join(dir, '.ethlete', 'design', 'tomflix');
  const start = join(folder, 'pages', 'start');
  await rm(start, { recursive: true, force: true });
  await cp(fileURLToPath(new URL('./fixtures/tomflix-free-round', import.meta.url)), join(start, 'layouts-round-1'), {
    recursive: true,
  });
  const round = (file) => readFile(join(start, 'layouts-round-1', file), 'utf8');
  await adoptOption(folder, { step: 'startseite', round: 1, id: 'kopfleiste' });

  return { dir, folder, start, round };
};

test('the pick stores a free variant byte-exact as page.html and page.css and the start page shows it', async (t) => {
  const { readFile, rm } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { dir, folder, start, round } = await adoptedFreeProductOf();
  t.after(() => rm(dir, { recursive: true, force: true }));

  assert.equal(await readFile(join(start, 'page.html'), 'utf8'), await round('kopfleiste.html'));
  assert.equal(await readFile(join(start, 'page.css'), 'utf8'), await round('kopfleiste.css'));
  assert.deepEqual(JSON.parse(await readFile(join(start, 'page.json'), 'utf8')), { free: true });
  const state = await startStateOf(folder);
  assert.deepEqual(state.errors, []);
  assert.equal(state.page.free.html, await round('kopfleiste.html'));
  assert.deepEqual(
    state.page.sections.map((section) => section.id),
    ['kopf', 'buehne', 'regal', 'fuss'],
  );
  assert.equal(state.adoptedUpTo.startseite, 1);
  assert.deepEqual(state.refusals, []);
});

test('a section change and a further page on a free start page refuse with a German line', async (t) => {
  const { cp, mkdir, rm, writeFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { dir, folder, start } = await adoptedFreeProductOf();
  t.after(() => rm(dir, { recursive: true, force: true }));

  await assert.rejects(moveSection(folder, 'buehne', 1), { message: FREE_SECTION_REFUSAL });
  await assert.rejects(dropSection(folder, 'buehne'), { message: FREE_SECTION_REFUSAL });
  await mkdir(join(start, 'buehne-round-1'));
  await writeFile(join(start, 'buehne-round-1', 'a.json'), '{}');
  await cp(
    fileURLToPath(new URL('./fixtures/tomflix-sammlung-round', import.meta.url)),
    join(folder, 'pages', 'sammlung', 'layouts-round-1'),
    { recursive: true },
  );
  const state = await startStateOf(folder);
  assert.deepEqual(state.refusals, [FREE_SECTION_REFUSAL, FREE_PAGES_REFUSAL]);
  assert.deepEqual(state.sectionRounds, []);
  assert.deepEqual(state.missingPages, []);
  assert.deepEqual(
    state.pages.map((entry) => entry.id),
    ['start'],
  );
  assert.deepEqual(state.errors, []);
});

test('a free page names its sections by data-name and falls back to the id', () => {
  const page = freePageOf({
    html: '<header data-section="kopf" data-name=" Kopfzeile "></header><main data-section="regale"></main>',
  });

  assert.deepEqual(page.sections, [
    { id: 'kopf', name: 'Kopfzeile' },
    { id: 'regale', name: 'regale' },
  ]);
  assert.equal(frameOf(page), null);
  assert.deepEqual(pageOf('{ "free": true }', { html: page.free.html }).sections, page.sections);
  assert.throws(() => pageOf('{ "free": true }', { id: 'sammlung', html: page.free.html }), /Nur die Startseite/u);
});
