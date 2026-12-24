import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NgtscProgram } from '@angular/compiler-cli';
import ts from 'typescript';
import { designSourceRefusalOf } from '../design-source-fence.mts';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { startStateOf } from './product-state.mjs';
import { framePlaceOf, standsAfterOf, withNewSectionOf } from './section-preview.mjs';

const MODULES = fileURLToPath(new URL('../../../node_modules', import.meta.url));

const PAGES = [
  {
    name: 'shop',
    section: 'suche',
    files: {
      'pages/start/page.html': `<section studio-element-suche #feld data-section="suche" data-name="Suche" [titel]="titel()"></section>
<section studio-element-regal data-section="regal" data-name="Regal"></section><p>{{ stand() }}</p>`,
      'pages/start/page.css': '',
      'pages/start/page.component.ts': `export class Seite { private readonly geheim = signal('privat'); protected readonly titel = signal(''); private readonly suche = viewChild(DesignProduktAElementSuche);
  constructor() { this.titel.set('aus dem Konstruktor'); }
  protected stand() { return this.geheim() + ' ' + this.suche()?.begriff(); } }`,
      'elements/suche/suche.json': '{ "name": "Suche", "page": "start", "tag": "section" }',
      'elements/suche/suche.css': ':host { display: grid; }',
      'elements/suche/suche.html': '<h1>ALT {{ titel() }}</h1>',
      'elements/suche/suche.component.ts':
        "export class Suche { public titel = input.required<string>(); public begriff = signal('alt'); }",
      'elements/regal/regal.json': '{ "name": "Regal", "page": "start", "tag": "section" }',
      'elements/regal/regal.html': '<h2>Regal</h2>',
    },
    alternative: {
      html: '<h1>NEU {{ titel() }}</h1>',
      source: "export class A { public begriff = signal('neu'); }",
    },
    shown: [/NEU aus dem Konstruktor/u, /<h2[^>]*>Regal/u, /privat neu/u],
  },
  {
    name: 'club',
    section: 'spiele',
    files: {
      'pages/start/page.html': `@if (offen()) {<section studio-element-spiele #plan data-section="spiele" data-name="Spiele" [team]="team"></section>}
<nav data-section="leiste" data-name="Leiste">{{ stand() }}</nav>`,
      'pages/start/page.css': '',
      'pages/start/page.component.ts': `export class Seite { protected readonly offen = signal(true); private plan = viewChild<any>('plan'); protected team = 'Damen';
  protected stand() { return 'Anzahl ' + this.plan()?.anzahl; } }`,
      'elements/spiele/spiele.json': '{ "name": "Spiele", "page": "start", "tag": "section" }',
      'elements/spiele/spiele.css': ':host { display: grid; }',
      'elements/spiele/spiele.html': '<h1>ALT {{ team() }}</h1>',
      'elements/spiele/spiele.component.ts':
        "export class Spiele { public team = input('Herren'); public anzahl = 1; }",
    },
    alternative: {
      html: '<ul><li>NEU {{ team() }}</li></ul>',
      source: 'export class A { public anzahl = 2; }',
    },
    shown: [/NEU Damen/u, /Anzahl 2/u],
  },
];

const productOf = async (t, { section, files, alternative }, { after = false } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-section-preview-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const product = join(root, '.ethlete', 'design', 'produkt-a');
  const round = `pages/start/${after ? 'new-sections' : section}-round-1`;
  await writeSplitPage(product, {
    ...files,
    'pages/start/changes.json': JSON.stringify({ asked: [section] }),
    [`${round}/a.json`]: JSON.stringify({
      name: 'Anders',
      why: 'Weil.',
      recommended: true,
      ...(after ? { section: { id: 'neues', name: 'Neues "Stück"', after: section } } : {}),
    }),
    [`${round}/a.html`]: alternative.html,
    [`${round}/a.css`]: ':host { display: block; }',
    [`${round}/a.component.ts`]: alternative.source,
  });
  const read = async () => {
    const state = await startStateOf(product);

    return { state, alternative: state.sectionRounds[0]?.alternatives[0] };
  };

  return { product, round: join(product, round), read };
};

/** Compiles the generated files as Angular does and renders the page class of `file` to HTML. */
const renderedOf = async (product, file) => {
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ES2022,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    baseUrl: MODULES,
    paths: { '*': ['./*'] },
    rootDir: product,
    outDir: join(product, 'out'),
    noEmitOnError: false,
    types: [],
  };
  const program = new NgtscProgram([file], options, ts.createCompilerHost(options));
  await program.compiler.analyzeAsync();
  program.emit();
  const out = join(product, 'out');
  for (const name of await readdir(out, { recursive: true })) {
    const path = join(out, name);
    if (!name.endsWith('.js') || !(await stat(path)).isFile()) continue;
    const source = await readFile(path, 'utf8');
    await writeFile(
      path,
      source.replace(/(from\s+["'])([^"']+)(["'])/gu, (_, before, from, end) => {
        const to = from.startsWith('.')
          ? pathToFileURL(join(dirname(path), `${from}.js`)).href
          : import.meta.resolve(from);

        return `${before}${to}${end}`;
      }),
    );
  }
  await writeFile(join(out, 'package.json'), '{ "type": "module" }');
  await import('@angular/compiler');
  const { reflectComponentType, provideZonelessChangeDetection } = await import('@angular/core');
  const { bootstrapApplication } = await import('@angular/platform-browser');
  const { provideServerRendering, renderApplication } = await import('@angular/platform-server');
  const module = await import(pathToFileURL(file.replace(product, out).replace(/\.ts$/u, '.js')).href);
  const page = Object.values(module).find((one) => reflectComponentType(one));
  const { selector } = reflectComponentType(page);

  return renderApplication(
    (context) =>
      bootstrapApplication(page, { providers: [provideServerRendering(), provideZonelessChangeDetection()] }, context),
    { document: `<html><head></head><body><${selector}></${selector}></body></html>` },
  );
};

for (const page of PAGES) {
  test(`${page.name}: a copy of the section never shares its css scope with the page's own`, async (t) => {
    const html = page.files[`elements/${page.section}/${page.section}.html`];
    const source = page.files[`elements/${page.section}/${page.section}.component.ts`];
    const { product, read } = await productOf(t, { ...page, alternative: { html, source } });
    const { component } = (await read()).alternative;
    assert.equal(component.error, undefined);
    await renderedOf(product, component.file);
    const scopeOf = async (path) =>
      Object.values(await import(pathToFileURL(join(product, 'out', `${path}.component.js`)).href))[0].ɵcmp.id;
    assert.notEqual(
      await scopeOf(`pages/start/${page.section}-round-1/a`),
      await scopeOf(`elements/${page.section}/${page.section}`),
    );
  });

  test(`${page.name}: the alternative renders inside the page's own class, with its values`, async (t) => {
    const { product, round, read } = await productOf(t, page);
    const { state, alternative } = await read();
    assert.deepEqual(state.errors, []);
    assert.equal(alternative.component.error, undefined);
    assert.equal(alternative.component.file, join(round, 'a.page.component.ts'));
    const html = await renderedOf(product, alternative.component.file);
    for (const shown of page.shown) assert.match(html, shown);
    assert.doesNotMatch(html, /ALT/u);
  });

  test(`${page.name}: a new section renders right after its neighbour, the page stays`, async (t) => {
    const alternative = { html: '<h3>{{ wort }}</h3>', source: "export class A { protected wort = 'Dazu'; }" };
    const { product, read } = await productOf(t, { ...page, alternative }, { after: true });
    const shown = (await read()).alternative;
    assert.equal(shown.component.error, undefined);
    const html = await renderedOf(product, shown.component.file);
    assert.match(html, /ALT[\s\S]*<\/section>\s*<section[^>]*data-section="neues"[\s\S]*<h3[^>]*>Dazu/u);
  });

  test(`${page.name}: an alternative names the errors of its template and of its class together`, async (t) => {
    const alternative = {
      html: '<et-gibt-es-nicht></et-gibt-es-nicht>',
      source: 'export class A { protected breit = () => window.innerWidth; }',
    };
    const { read } = await productOf(t, { ...page, alternative }, { after: true });
    const { refusals } = (await read()).alternative.component;
    assert.match(refusals.join('\n'), /et-gibt-es-nicht/u);
    assert.match(refusals.join('\n'), /"window" ist im Design-Code nicht erlaubt/u);
  });

  test(`${page.name}: the generated files pass the fence and stay byte for byte on a second read`, async (t) => {
    const { round, read } = await productOf(t, page);
    await read();
    const files = ['a.component.ts', 'a.page.component.ts'].map((name) => join(round, name));
    const sources = await Promise.all(files.map((file) => readFile(file, 'utf8')));
    for (const [at, file] of files.entries()) assert.equal(designSourceRefusalOf(sources[at], file), null);
    const times = async () => Promise.all(files.map(async (file) => (await stat(file)).mtimeMs));
    const before = await times();
    await read();
    assert.deepEqual(await times(), before);
  });
}

const phone = (css) => `@media (max-width: 600px) { ${css} }`;
const BARS = [
  {
    product: 'shop, a tab nav the page css fixes to the bottom and hides on desktop',
    bar: 'tabs',
    above: 'kopf',
    top: '<header data-section="kopf" data-shared>Laden</header>\n<nav class="tabs" data-section="tabs" data-shared>Start</nav>',
    css: `${phone('.tabs { position: fixed; left: 0; bottom: 0; }')} @media (min-width: 601px) { .tabs { display: none; } }`,
    elements: {},
    own: '<main>\n<section data-section="angebot">Angebot</section>\n</main>',
  },
  {
    product: 'club, a phone-only aside its element fixes with inset',
    bar: 'leiste',
    above: null,
    top: '<aside studio-element-leiste data-section="leiste" data-shared data-only="phone"></aside>',
    css: '',
    elements: { leiste: phone(':host { position: fixed; inset: auto 0 calc(1px + 2px) 0; }') },
    own: '<section data-section="spiele">Spiele</section>\n<section data-section="tabelle">Tabelle</section>',
  },
];

const barFolderOf = async (t, { top, css, elements, own }) => {
  const folder = await mkdtemp(join(tmpdir(), 'bottom-bar-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const files = {
    'pages/start/page.html': `${top}\n${own}\n`,
    'pages/start/page.css': css,
    'pages/mehr/content.html':
      '<section data-section="eins">Eins</section>\n<section data-section="zwei">Zwei</section>\n',
    ...Object.fromEntries(
      Object.entries(elements).flatMap(([id, style]) => [
        [`elements/${id}/${id}.html`, '<p>x</p>'],
        [`elements/${id}/${id}.css`, style],
      ]),
    ),
  };
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }

  return folder;
};

const orderAfter = async (folder, pageId, section) => {
  const file = join(folder, pageId === 'start' ? 'pages/start/page.html' : `pages/${pageId}/content.html`);
  const html = withNewSectionOf(
    await readFile(file, 'utf8'),
    section,
    { id: 'neu', name: 'Neu' },
    framePlaceOf(folder, { pageId, section }),
  );

  return [...html.matchAll(/data-section="([^"]+)"/gu)].map(([, id]) => id);
};

for (const bar of BARS) {
  test(`${bar.product}: a new section at the bar follows the last own section`, async (t) => {
    const folder = await barFolderOf(t, bar);
    const start = await orderAfter(folder, 'start', bar.bar);

    assert.equal(start.at(-1), 'neu', String(start));
    assert.deepEqual(await orderAfter(folder, 'mehr', bar.bar), ['eins', 'zwei', 'neu']);
  });
}

for (const bar of BARS)
  test(`${bar.product}: the first section stands below the frame, and is not said to follow the bar`, async (t) => {
    const folder = await barFolderOf(t, bar);
    const start = await orderAfter(folder, 'start', null);
    const [own] = /(?<=data-section=")[^"]+/u.exec(bar.own);

    assert.equal(start[start.indexOf(own) - 1], 'neu', String(start));
    assert.deepEqual(await orderAfter(folder, 'mehr', null), ['neu', 'eins', 'zwei']);
    const html = start.map((id) => `<section data-section="${id}"></section>`).join('');
    assert.equal(standsAfterOf(folder, html, 'neu'), bar.above);
  });

const TOP_HEADERS = {
  'static on every width': '',
  'fixed to the top': '.kopf { position: fixed; top: 0; }',
  'static on desktop, fixed on phone without an edge': phone('.kopf { position: fixed; }'),
  'static on desktop, fixed to the top on phone': phone('.kopf { position: fixed; inset: 0 0 auto; }'),
  'static on desktop, fixed to the bottom on phone': phone('.kopf { position: fixed; bottom: 0; }'),
};

for (const [name, css] of Object.entries(TOP_HEADERS)) {
  test(`a header ${name} keeps the new section before the own ones`, async (t) => {
    const folder = await barFolderOf(t, {
      top: '<header class="kopf" data-section="kopf" data-shared>Kopf</header>',
      css,
      elements: {},
      own: '<section data-section="angebot">Angebot</section>',
    });

    assert.deepEqual(await orderAfter(folder, 'start', 'kopf'), ['kopf', 'neu', 'angebot']);
    assert.deepEqual(await orderAfter(folder, 'mehr', 'kopf'), ['neu', 'eins', 'zwei']);
  });
}
