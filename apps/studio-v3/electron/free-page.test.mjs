import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  freeAssetPathOf,
  freeAssetPathsOf,
  freePageAtViewportOf,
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

test('a template that binds its section ids leaves the missing-section check to the render, and keeps the literal rules', () => {
  const bound = '@for (id of ids; track id) { <section [attr.data-section]="id" [attr.data-name]="id">x</section> }';

  assert.deepEqual(freePageOf({ html: bound }).sections, []);
  assert.deepEqual(freePageOf({ html: '<div bind-attr.data-section="id">x</div>' }).sections, []);
  assert.throws(
    () => freePageOf({ html: `<p data-section="a">1</p><p data-section="a">2</p>${bound}` }),
    /data-section="a" steht mehrmals/u,
  );
  assert.throws(() => freePageOf({ html: '<main [attr.data-name]="x">x</main>' }), /Kein Teil der Seite/u);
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

/** A product with a picked free page; `before`: as a pick left it before picks were split. */
const adoptedFreeProductOf = async ({ before = false } = {}) => {
  const { cp, mkdtemp, readFile, rm, writeFile } = await import('node:fs/promises');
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
  if (before) {
    await writeFile(join(start, 'page.html'), await round('kopfleiste.html'));
    await writeFile(join(start, 'page.css'), await round('kopfleiste.css'));
    await writeFile(join(start, 'page.json'), '{ "free": true }');
    await writeFile(join(folder, 'start', 'adopted.json'), '{ "startseite": 1 }');
  } else await adoptOption(folder, { step: 'startseite', round: 1, id: 'kopfleiste' });

  return { dir, folder, start, round };
};

/** The html of the start page with every Baustein in its place, without the attributes that place them. */
const wholeStartHtmlOf = async (folder) => {
  const { pagesWithBausteine } = await import('./bausteine.mjs');
  const { page } = await startStateOf(folder);

  return pagesWithBausteine(folder, [{ id: 'start', page }])[0].page.free.html.replace(
    / studio-(?:element|component)-[a-z0-9-]+/gu,
    '',
  );
};

test('the pick splits a free variant into elements that hold its html and css byte-exact, and the start page shows them', async (t) => {
  const { readFile, rm } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { dir, folder, start, round } = await adoptedFreeProductOf();
  t.after(() => rm(dir, { recursive: true, force: true }));

  assert.deepEqual(JSON.parse(await readFile(join(start, 'page.json'), 'utf8')), { free: true, split: true });
  assert.equal(await wholeStartHtmlOf(folder), await round('kopfleiste.html'));
  const ids = ['kopf', 'buehne', 'regal', 'fuss'];
  const sheets = await Promise.all(ids.map((id) => readFile(join(folder, 'elements', id, `${id}.css`), 'utf8')));
  assert.deepEqual(
    sheets.map((css) => css.replace(/:host\(([^)]*)\)/gu, '$1').trim()),
    (await round('kopfleiste.css')).trim().split('\n'),
  );
  const state = await startStateOf(folder);
  assert.deepEqual(state.errors, []);
  assert.deepEqual(
    state.page.sections.map((section) => section.id),
    ['kopf', 'buehne', 'regal', 'fuss'],
  );
  assert.equal(state.adoptedUpTo.startseite, 1);
  assert.deepEqual(state.refusals, []);
});

const NEXT_HTML = '<main data-section="neu" data-name="Neu"><p>Zweite Runde</p></main>\n';

const withSecondRound = async (start) => {
  const { mkdir, writeFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const dir = join(start, 'layouts-round-2');
  await mkdir(dir);
  await writeFile(join(dir, 'neu.html'), NEXT_HTML);
  await writeFile(join(dir, 'neu.css'), '.neu { color: inherit; }');
  await writeFile(join(dir, 'neu.json'), JSON.stringify({ name: 'Neu', why: 'Ein Satz.', recommended: true }));
};
const pickNext = (folder) => adoptOption(folder, { step: 'startseite', round: 2, id: 'neu' });

test('the pick of a newer round replaces the free start page and keeps the last one in previous', async (t) => {
  const { readFile, readdir, rm } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { dir, folder, start } = await adoptedFreeProductOf();
  t.after(() => rm(dir, { recursive: true, force: true }));
  await startStateOf(folder);
  const oldHtml = await readFile(join(start, 'page.html'), 'utf8');
  const oldCss = await readFile(join(start, 'page.css'), 'utf8');
  const oldSource = await readFile(join(start, 'page.component.ts'), 'utf8').catch(() => null);
  await withSecondRound(start);
  await pickNext(folder);

  assert.equal(await wholeStartHtmlOf(folder), NEXT_HTML);
  assert.deepEqual(await readdir(join(folder, 'elements')), ['neu']);
  assert.equal(await readFile(join(start, 'previous', 'page.html'), 'utf8'), oldHtml);
  assert.equal(await readFile(join(start, 'previous', 'page.css'), 'utf8'), oldCss);
  assert.match(await readFile(join(start, 'previous', 'elements', 'regal', 'regal.html'), 'utf8'), /Weiterschauen/u);
  assert.equal(await readFile(join(start, 'previous', 'page.component.ts'), 'utf8').catch(() => null), oldSource);
  assert.ok(!(await readdir(start)).includes('replacing.json'));
  const state = await startStateOf(folder);
  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.refusals, []);
  assert.deepEqual(
    state.pages.map(({ id }) => id),
    ['start'],
  );
  assert.deepEqual(
    state.layoutRounds.map(({ number }) => number),
    [1, 2],
  );
  assert.equal(state.adoptedUpTo.startseite, 2);
  await assert.rejects(pickNext(folder), /steht schon/u);
});

test('a replacement that fails half way leaves one whole page: the old one before the journal, the new one after recovery', async (t) => {
  const { readFile, rm } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { useTextWriter } = await import('./atomic-write.mjs');
  const { finishReplaceFiles } = await import('./start-page-replace.mjs');
  const { writeFile } = await import('node:fs/promises');
  const { dir, folder, start, round } = await adoptedFreeProductOf();
  t.after(() => rm(dir, { recursive: true, force: true }));
  await withSecondRound(start);
  const failingAt = async (pattern) => {
    const restore = useTextWriter((path, text) => {
      if (pattern.test(path)) throw new Error('Platte voll');

      return writeFile(path, text);
    });
    await assert.rejects(pickNext(folder), /Platte voll/u);
    restore();
  };

  await failingAt(/replacing\.json/u);
  await finishReplaceFiles(folder);
  assert.equal(await wholeStartHtmlOf(folder), await round('kopfleiste.html'));

  await failingAt(/previous/u);
  await finishReplaceFiles(folder);
  assert.equal(await wholeStartHtmlOf(folder), NEXT_HTML);
  assert.match(await readFile(join(start, 'previous', 'elements', 'regal', 'regal.html'), 'utf8'), /Weiterschauen/u);
  assert.equal((await startStateOf(folder)).adoptedUpTo.startseite, 2);
});

test('the pick keeps a free variant component class, so the adopted page renders its control flow the same', async (t) => {
  const { cp, mkdtemp, readFile, rm, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'studio-free-adopt-ts-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(fileURLToPath(new URL('./fixtures/cases/test-3', import.meta.url)), dir, { recursive: true });
  const folder = join(dir, '.ethlete', 'design', 'tomflix');
  const start = join(folder, 'pages', 'start');
  await rm(start, { recursive: true, force: true });
  const round = join(start, 'layouts-round-1');
  await cp(fileURLToPath(new URL('./fixtures/tomflix-free-round', import.meta.url)), round, { recursive: true });
  await writeFile(
    join(round, 'kopfleiste.html'),
    '<header data-section="kopf">@if (showHero) {<h1 class="held">Held</h1>}<button et-button>Los</button></header>\n',
  );
  const before = await startStateOf(folder);
  const variant = before.layoutRounds[0].variants.find((candidate) => candidate.id === 'kopfleiste');
  assert.equal(variant.page.component.file, join(round, 'kopfleiste.component.ts'));
  const scaffolded = await readFile(join(round, 'kopfleiste.component.ts'), 'utf8');
  await writeFile(
    join(round, 'kopfleiste.component.ts'),
    scaffolded.replace(/\{\}\s*$/u, '{\n  protected readonly showHero = true;\n}\n'),
  );

  await adoptOption(folder, { step: 'startseite', round: 1, id: 'kopfleiste' });

  const adopted = await readFile(join(start, 'page.component.ts'), 'utf8');
  assert.match(adopted, /templateUrl: '\.\/page\.html'/u);
  assert.match(adopted, /styleUrl: '\.\/page\.css'/u);
  assert.match(adopted, /host: \{ 'data-free-body': '' \}/u);
  assert.match(adopted, /protected readonly showHero = true;/u);
  const state = await startStateOf(folder);
  assert.deepEqual(state.errors, []);
  assert.equal(state.page.component.file, join(start, 'page.component.ts'));
  const read = await readFile(join(start, 'page.component.ts'), 'utf8');
  assert.match(read, /imports: \[DesignTomflixElementKopf\]/u);
  assert.match(read, /protected readonly showHero = true;/u);
  await startStateOf(folder);
  assert.equal(await readFile(join(start, 'page.component.ts'), 'utf8'), read, 'a second read changes nothing');
  assert.match(await readFile(join(start, 'page.html'), 'utf8'), /\[(\w+)\]="showHero"/u);
  const element = await readFile(join(folder, 'elements', 'kopf', 'kopf.component.ts'), 'utf8');
  assert.match(element, /imports: \[BUTTON_IMPORTS\]/u);
  assert.match(element, /get showHero\(\)/u);
  assert.match(await readFile(join(folder, 'elements', 'kopf', 'kopf.html'), 'utf8'), /@if \(showHero\) \{<h1/u);
});

test('an adopted free page Angular cannot parse names its parse error; one with a part Studio cannot expand names the refusal', async (t) => {
  const { readFile, rm, writeFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { dir, folder, start } = await adoptedFreeProductOf();
  t.after(() => rm(dir, { recursive: true, force: true }));
  assert.equal((await startStateOf(folder)).page.component.file, join(start, 'page.component.ts'));

  const html = await readFile(join(start, 'page.html'), 'utf8');
  await writeFile(join(start, 'page.html'), html.replace('</header>', '<p>{ offen</p></header>'));
  const broken = (await startStateOf(folder)).page.component;
  assert.equal(broken.file, join(start, 'page.component.ts'));
  assert.match(broken.error, /^Die Vorlage ist fehlerhaft/u);
  assert.match(broken.refusals.join('\n'), /\{/u);

  await writeFile(join(start, 'page.html'), html.replace('</header>', '<studio-part ref="x">X</studio-part></header>'));
  const unknownRef = (await startStateOf(folder)).page.component;
  assert.equal(unknownRef.file, join(start, 'page.component.ts'));
  assert.match(unknownRef.error, /^parts\.json braucht einen Eintrag für das Teil "x"/u);
  await writeFile(
    join(start, 'page.html'),
    html.replace('</header>', '<studio-part ref="x"><div studio-role="track">X</div></studio-part></header>'),
  );
  assert.match((await startStateOf(folder)).page.component.error, /Teil "x"/u);
});

test('a free start page from before the scaffold with literal braces Angular cannot parse shows its error instead of the free page site', async (t) => {
  const { readFile, rm, writeFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { dir, folder, start } = await adoptedFreeProductOf({ before: true });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await rm(join(start, 'page.component.ts'), { force: true });
  const html = (await readFile(join(start, 'page.html'), 'utf8')).replace('</header>', '<p>{draft}</p></header>');
  await writeFile(join(start, 'page.html'), html);

  const state = await startStateOf(folder);
  assert.match(state.page.component.error, /^Die Vorlage ist fehlerhaft/u);
  assert.equal(state.page.free.html, html);
});

test('a section change and a further page on a free start page picked before the split refuse with a German line', async (t) => {
  const { cp, mkdir, rm, writeFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { dir, folder, start } = await adoptedFreeProductOf({ before: true });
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
  await writeFile(join(start, 'changes.json'), '{ "settledAt": { "buehne": 1 } }');
  assert.deepEqual((await startStateOf(folder)).refusals, [FREE_PAGES_REFUSAL]);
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
