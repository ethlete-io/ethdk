import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { sourceTextMarkOf } from './source-text-mark.mjs';
import { transformAngularFileSync } from '@oxc-angular/vite/api';
import { designSourceFence, designSourceRefusalOf, designTemplateTransform } from '../design-source-fence.mts';

const FILE = '/p/.ethlete/design/app/pages/start/layouts-round-1/variante-a/page.component.ts';
const refusal = (code) => designSourceRefusalOf(code, FILE);

test('a scaffolded component passes', () => {
  const code = `import { Component, signal } from '@angular/core';
@Component({ selector: 'x', templateUrl: './a.html', imports: [] })
export class Alt { protected readonly count = signal(0); }`;
  assert.equal(refusal(code), null);
});

test('the window is read for a media query alone, whatever leads to it', () => {
  const query = "matchMedia('(prefers-reduced-motion: reduce)').matches;";
  for (const start of ['window.', 'el.ownerDocument.defaultView?.', 'list[0]?.ownerDocument.defaultView?.'])
    assert.equal(refusal(`export const still = (el, list) => ${start}${query}`), null, start);
  for (const start of ['window.open().', 'window.parent.', 'document.body.ownerDocument.defaultView.'])
    assert.match(refusal(`export const still = () => ${start}${query}`), /nicht erlaubt/, start);
});

test('imports inside the product pass, escaping it is refused', () => {
  assert.equal(refusal(`import { HILFE } from '../shared';`), null);
  assert.match(refusal(`import { x } from '../../../../../x';`), /Zeile 1.*nicht erlaubt/);
  assert.match(refusal(`import { x } from './a?raw';`), /nicht erlaubt/);
});

test('foreign import specifiers are refused', () => {
  for (const spec of ['node:fs', 'electron', 'lodash', '/@fs/etc/passwd', 'https://x.y/z.js']) {
    assert.match(refusal(`import x from '${spec}';`), /Import ".*" ist nicht erlaubt/, spec);
  }
  assert.match(refusal(`export * from 'fs';`), /nicht erlaubt/);
});

test('allowed packages pass', () => {
  assert.equal(
    refusal(
      `import { DOCUMENT } from '@angular/common';\nimport { inject } from '@angular/core';\nconst d = inject(DOCUMENT);`,
    ),
    null,
  );
  assert.equal(
    refusal(`import { map } from 'rxjs/operators';\nimport { toSignal } from '@angular/core/rxjs-interop';`),
    null,
  );
});

test('forbidden globals and escapes are refused', () => {
  const bad = [
    'parent.foo',
    'top.location',
    'window.opener',
    'globalThis.x',
    'document.defaultView.parent',
    'localStorage.getItem("a")',
    "fetch('/x')",
    "import('./x')",
    "eval('1')",
    "require('fs')",
    'import.meta.url',
    'x.contentWindow',
    "x['ownerDocument']",
  ];
  for (const code of bad) assert.ok(refusal(`const a = 1;\n${code};`), code);
  assert.match(refusal(`const a = 1;\nconst b = 2;\nparent.foo;`), /Zeile 3.*"parent"/);
});

test('harmless uses pass', () => {
  const ok = [
    'class A { parent = 1; m() { return this.parent; } }',
    'const o = { parent: 1 };',
    'const top = 1; top + 1;',
    'let x: Window | undefined;',
    'function f(node: { parent: number }) { return node.parent; }',
    'function g(window: number) { return window; }',
  ];
  for (const code of ok) assert.equal(refusal(code), null, code);
});

test('type-only imports and exports pass, a mixed import stays checked', () => {
  assert.equal(refusal(`import type { Plugin } from 'vite';\nexport type { Plugin } from 'vite';`), null);
  assert.match(refusal(`import { type Plugin, createServer } from 'vite';`), /Import "vite" ist nicht erlaubt/u);
});

test('@angular/cdk and its entry points pass, @angular/common/http stays refused', () => {
  assert.equal(
    refusal(`import { A11yModule } from '@angular/cdk/a11y';\nimport { Platform } from '@angular/cdk';`),
    null,
  );
  const message = refusal(`import { HttpClient } from '@angular/common/http';`);
  assert.match(message, /@angular\/common\/http/u);
  assert.match(message, /@angular\/cdk/u);
  assert.doesNotMatch(message, /@angular\/\*/u);
});

test('an allowed package name with a dot segment or a query is refused', () => {
  for (const spec of ['@angular/cdk/../../x', '@angular/cdk/./a11y', '@angular/cdk//a11y', '@angular/cdk/a11y?raw']) {
    assert.match(refusal(`import { x } from '${spec}';`), /nicht erlaubt/u, spec);
  }
});

test('opener and frameElement are refused only on a window-like receiver', () => {
  assert.equal(
    refusal(`const card = { opener: 'Willkommen', frameElement: 1 };\ncard.opener;\ncard['frameElement'];`),
    null,
  );
  for (const code of ['window.opener', 'self.frameElement', "top['opener']", 'document.defaultView.opener']) {
    assert.match(refusal(code), /nicht erlaubt/u, code);
  }
});

test('the plugin judges the code it is handed, not the file on disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'design-source-fence-'));
  const file = join(dir, '.ethlete/design/produkt/v/page.component.ts');
  await mkdir(dirname(file), { recursive: true });
  const plugin = designSourceFence();
  const run = (code) => plugin.transform.handler.call({}, code, `${file}?t=1`);
  try {
    await writeFile(file, `export const B = () => parent;\n`);
    assert.equal(run(`export class A {}\n`), undefined);
    await writeFile(file, `export class A {}\n`);
    assert.match(run(`export const B = () => parent;\n`).code, /parent/u);
    assert.equal(plugin.transform.order, 'pre');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the plugin throws for a refused design file and ignores the rest', () => {
  const plugin = designSourceFence();
  const run = (code, id) => plugin.transform.handler.call({}, code, id);
  const refused = run(`fetch('/x');`, `${FILE}?t=1`);
  assert.match(refused.code, /^throw new Error\(/);
  assert.equal(run(`const a = 1;`, FILE), undefined);
  assert.equal(run(`fetch('/x');`, '/p/src/app.ts'), undefined);
  for (const ext of ['js', 'mjs', 'cjs', 'mts', 'cts']) {
    assert.match(run(`fetch('/x');`, FILE.replace(/\.ts$/u, `.${ext}`)).code, /^throw new Error\(/u, ext);
  }
  assert.equal(run(`fetch('/x');`, FILE.replace(/\.ts$/u, '.css')), undefined);
  assert.equal(plugin.enforce, 'pre');
});

test('a .tsx, .jsx or extensionless design helper is judged, in the parser mode of its file type', () => {
  const plugin = designSourceFence();
  const run = (code, id) => plugin.transform.handler.call({}, code, id);
  for (const ext of ['.tsx', '.jsx', '']) {
    const id = FILE.replace(/page\.component\.ts$/u, `helper${ext}`);
    assert.match(run(`fetch('/x');`, id)?.code ?? '', /^throw new Error\(/u, ext || 'extensionless');
    assert.equal(run(`const a = 1;`, id), undefined, ext || 'extensionless');
  }
  const tsx = FILE.replace(/\.ts$/u, '.tsx');
  assert.match(
    designSourceRefusalOf(`export const A = () => <a title="x">{parent.name}</a>;\n`, tsx) ?? '',
    /"parent"/u,
  );
  assert.equal(designSourceRefusalOf(`export const A = <T,>(x: T) => <b>{x}</b>;\n`, tsx), null);
  assert.match(
    designSourceRefusalOf(`export const A = () => <i>{top.location}</i>;\n`, FILE.replace(/\.ts$/u, '.jsx')) ?? '',
    /"top"/u,
  );
  assert.equal(run(`fetch('/x');`, '/p/.ethlete/design/app/pages/start/README.md'), undefined);
});

test('a name declared in one scope does not exempt a global use of it in another', () => {
  assert.match(
    refusal(`function f(parent) { return parent; }\nexport const g = () => parent.x;`),
    /Zeile 2.*"parent"/u,
  );
  assert.match(refusal(`{ const top = 1; }\nexport const t = top;`), /Zeile 2.*"top"/u);
  assert.match(refusal(`class A { m(window) { return window; } }\nexport const o = { window };`), /Zeile 2.*"window"/u);
  assert.match(refusal(`declare const window: any;\nwindow.name;`), /Zeile 2.*"window"/u);
  assert.match(
    refusal(`declare namespace N { const top: any; }\ndeclare global { var parent: any; }\ntop; parent;`),
    /Zeile 3/u,
  );
  assert.equal(refusal(`const parent = 1;\nexport const o = { parent };\nexport const p = () => parent + 1;`), null);
});

test('type-only declarations and implements clauses are not runtime references', () => {
  assert.equal(refusal(`type parent = { title: string };\nclass Card implements parent { title = 'Card'; }`), null);
  assert.equal(refusal(`interface Card extends top { x: 1 }\nclass C implements window, top {}`), null);
  assert.match(refusal(`class Card extends parent {}`), /"parent"/u);
});

test('destructuring a banned property is refused', () => {
  const bad = [
    'const { ownerDocument: doc } = element;',
    'const { ownerDocument } = element;',
    "const { ['contentWindow']: w } = frame;",
    "const { 'defaultView': v } = doc;",
    'function f({ a: { ownerDocument } }) { return ownerDocument; }',
    'let d; ({ ownerDocument: d } = element);',
    'let d; [{ contentDocument: d }] = frames2;',
    "let d; ({ ['defaultView']: d } = doc);",
    'for (const { ownerDocument } of nodes) {}',
    'const { top } = event.view;',
    'const { opener } = doc.defaultView;',
  ];
  for (const code of bad) assert.match(refusal(code), /nicht erlaubt/u, code);
});

test('a window reached through a UI event view is refused', () => {
  for (const code of ['event.view.top', "e.view['parent'].x", 'event.view.localStorage', 'event.view.window.name']) {
    assert.match(refusal(code), /nicht erlaubt/u, code);
  }
});

test('ordinary destructuring and view fields pass', () => {
  const ok = [
    'const { title: t, opener } = card;',
    'const { parent } = node;',
    'const o = { ownerDocument: 1 };',
    'let a; ({ title: a } = card);',
    'export class V { view = { top: 1 }; m() { return this.view.top; } }',
  ];
  for (const code of ok) assert.equal(refusal(code), null, code);
});

test('Angular private exports are refused across named, namespace, default and re-exports', () => {
  for (const code of [
    `import { ɵglobal } from '@angular/core';`,
    `import { ɵglobal as g } from '@angular/core';`,
    `import { inject, ɵɵdefineComponent } from '@angular/core';`,
    `import { ɵgetDOM } from '@angular/common';`,
    `import * as core from '@angular/core';`,
    `import core from '@angular/core';`,
    `import core, { inject } from '@angular/core';`,
    `export { ɵglobal } from '@angular/core';`,
    `export { ɵglobal as g } from '@angular/core';`,
    `export * from '@angular/core';`,
    `export * as core from '@angular/core';`,
    `import { ɵglobal } from '../shared';`,
    `import { x } from '../shared';\nconst g = x.ɵglobal;`,
    `import { x } from '../shared';\nconst g = x['ɵglobal'];`,
    `import { x } from '../shared';\nconst { ɵglobal: g } = x;`,
    `const ɵglobal = 1;\nexport { ɵglobal };`,
  ]) {
    assert.match(refusal(code) ?? '', /Zeile \d+\): .*nicht erlaubt/u, code);
  }
  assert.equal(refusal(`import { inject, signal } from '@angular/core';\nexport * from '../shared';`), null);
});

test('an element schema that would hide an unknown element is refused, by import, by property and by the schemas key', () => {
  for (const code of [
    `import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';`,
    `import { NO_ERRORS_SCHEMA as none } from '@angular/core';`,
    `import * as core from '../shared';\nconst s = core.CUSTOM_ELEMENTS_SCHEMA;`,
    `import { Component } from '@angular/core';\nimport { S } from '../shared';\n@Component({ selector: 'x', template: '', schemas: S })\nexport class A {}`,
  ]) {
    assert.match(refusal(code) ?? '', /Zeile \d+\): .*(SCHEMA|schemas).*nicht erlaubt/u, code);
  }
  assert.equal(
    refusal(
      `import { Component } from '@angular/core';\n@Component({ selector: 'x', template: '' })\nexport class A {}`,
    ),
    null,
  );
});

test('a design template drops static handlers and script urls, resolves product assets, and a free page marks its own elements', () => {
  const free = '/p/.ethlete/design/app/pages/start/layouts-round-1/variante-c.html';
  const out = designTemplateTransform(
    '<p onclick="x()" (click)="y()"><a href=" javascript:z()">a</a><img src="assets/a.webp" srcset="/assets/b.webp 2x"></p>',
    free,
  );
  assert.equal(
    out,
    '<p data-free-el  (click)="y()"><a data-free-el >a</a><img data-free-el src="/@fs/p/.ethlete/design/app/assets/a.webp" srcset="/@fs/p/.ethlete/design/app/assets/b.webp 2x"></p>',
  );
  const component = FILE.replace('.ts', '.html');
  assert.equal(designTemplateTransform('<p onclick="x()">a</p>', component), '<p >a</p>');
});

test("a free page template marks only its own elements, never an SDK host, and a page folder's page.html is a free page", () => {
  const html =
    '<header><button et-button>Los</button><et-carousel><p>a</p></et-carousel><div etCarouselItem></div></header>';
  const markedIn = (file) => {
    const at = (tag) => `data-studio-at="${file}:${html.indexOf(tag)}"`;

    return `<header data-free-el><button ${at('<button')} data-part-id="" data-sdk="et-button" et-button>Los</button><et-carousel ${at('<et-carousel')} data-part-id="" data-sdk="et-carousel"><p data-free-el>a</p></et-carousel><div ${at('<div')} data-part-id="" data-sdk="etCarouselItem" data-sdk-directive etCarouselItem></div></header>`;
  };
  assert.equal(
    designTemplateTransform(html, '/p/.ethlete/design/app/pages/start/layouts-round-1/variante-c.html'),
    markedIn('pages/start/layouts-round-1/variante-c.html'),
  );
  const page = designTemplateTransform(html, '/p/.ethlete/design/app/pages/start/page.html');
  const text = ` data-studio-text="${sourceTextMarkOf(html)}"`;
  assert.equal(page.split(text).length - 1, 5);
  assert.match(page, /<p data-free-el data-studio-at="pages\/start\/page\.html:\d+"/u);
  assert.equal(
    page.replaceAll(text, '').replace(/(<(?:header|p) data-free-el) data-studio-at="[^"]+"/gu, '$1'),
    markedIn('pages/start/page.html'),
  );
  assert.equal(
    designTemplateTransform('<p>a</p>', '/p/.ethlete/design/app/pages/start/page.component.html'),
    '<p>a</p>',
  );
});

test('a free page keeps an element as its own where the SDK only gives it a theme or behaviour', () => {
  const marked = (html) => designTemplateTransform(html, FREE_TEMPLATE).includes(' data-free-el');
  for (const html of ['<dialog etProvideSurface></dialog>', '<aside etProvideColor></aside>', '<p etTooltip="x"></p>'])
    assert.equal(marked(html), true, html);
  for (const html of ['<button et-button etTooltip="x"></button>', '<div etCarouselItem></div>', '<i etIcon="x"></i>'])
    assert.equal(marked(html), false, html);
});

const FREE_TEMPLATE = '/p/.ethlete/design/app/pages/start/layouts-round-1/variante-c.html';

test('the html of a section alternative of a split page is a free page, its component template is not', () => {
  const start = '/p/.ethlete/design/app/pages/start';
  for (const file of ['regal-round-1/a.html', 'new-sections-round-2/b.html', 'new-sections-round-2/b.page.html']) {
    assert.equal(designTemplateTransform('<p>a</p>', `${start}/${file}`), '<p data-free-el>a</p>', file);
  }
  assert.equal(designTemplateTransform('<p>a</p>', `${start}/regal-round-1/a.component.html`), '<p>a</p>');
});

test('the page drawn with a new section keeps the classes of the page stylesheet as its own', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-new-section-page-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const start = join(root, '.ethlete', 'design', 'app', 'pages', 'start');
  await mkdir(start, { recursive: true });
  await writeFile(join(start, 'page.css'), '.grid { display: block; }');
  const html = '<p class="grid flex">a</p>';
  const page = designTemplateTransform(html, join(start, 'page.html'));
  assert.notEqual(page, designTemplateTransform(html, join(start, 'other', 'page.html')));
  assert.equal(
    designTemplateTransform(html, join(start, 'new-sections-round-1', 'a.page.html')),
    page.replace(/ data-studio-(?:at|text)="[^"]*"/gu, ''),
  );
});

test('a design template resolves ./assets, ../ and /assets in src, poster, srcset and inline css url() like a free page', () => {
  const out = designTemplateTransform(
    '<img src="./assets/logo.svg"><video poster="../assets/p.webp"></video><img srcset="./assets/a.png 1x, assets/b.png 2x"><div style="background: url(./assets/c.png)"></div><div style="background: url(\'assets/d.png\')"></div>',
    FREE_TEMPLATE,
  );
  assert.equal(out.includes('"./assets'), false, out);
  assert.match(out, /src="\/@fs\/p\/\.ethlete\/design\/app\/assets\/logo\.svg"/u);
  assert.match(out, /poster="\/@fs\/p\/\.ethlete\/design\/app\/assets\/p\.webp"/u);
  assert.match(
    out,
    /srcset="\/@fs\/p\/\.ethlete\/design\/app\/assets\/a\.png 1x, \/@fs\/p\/\.ethlete\/design\/app\/assets\/b\.png 2x"/u,
  );
  assert.match(out, /url\(\/@fs\/p\/\.ethlete\/design\/app\/assets\/c\.png\)/u);
  assert.match(out, /url\('\/@fs\/p\/\.ethlete\/design\/app\/assets\/d\.png'\)/u);
});

test('a design template turns viewport units in static inline styles into the frame lengths', () => {
  const out = designTemplateTransform(
    '<section style="height: 100vh; width: 50vw; min-height: 50svh; margin: 10vmin">100vh</section>',
    FREE_TEMPLATE,
  );
  assert.match(
    out,
    /style="height: calc\(100 \* var\(--studio-vh\)\); width: calc\(50 \* var\(--studio-vw\)\); min-height: calc\(50 \* var\(--studio-vh\)\); margin: calc\(10 \* min\(var\(--studio-vw\), var\(--studio-vh\)\)\)"/u,
  );
  assert.match(out, />100vh<\/section>/u);
});

test('a design template rewrites every srcset candidate, also with no space after the comma', () => {
  const out = designTemplateTransform('<img srcset="assets/a.png 1x,assets/b.png 2x">', FREE_TEMPLATE);
  assert.match(
    out,
    /srcset="\/@fs\/p\/\.ethlete\/design\/app\/assets\/a\.png 1x,\/@fs\/p\/\.ethlete\/design\/app\/assets\/b\.png 2x"/u,
  );
});

test('a design template keeps entity-quoted inline css urls inside their attribute', () => {
  const out = designTemplateTransform(
    '<div style="background:url(&quot;./assets/hero.png&quot;)"></div>',
    FREE_TEMPLATE,
  );
  assert.match(out, /style="background:url\(&quot;\/@fs\/p\/\.ethlete\/design\/app\/assets\/hero\.png&quot;\)"/u);
});

const LETS = {
  'a shop filters by a list it also shows':
    "@let sizes = ['S', 'M'];<i>{{ sizes }}</i><p>{{ stock().filter((s) => sizes.includes(s)) }}</p>",
  'a club extends a list it reads in the arrow function':
    '@let teams = names();\n@let all = teams.concat(stock().filter((t) => !teams.includes(t)));\n<p>{{ all }}</p>',
  'inside a block':
    '@if (stock()) {@let open = names();<b>{{ open }}</b><p>{{ stock().map((order) => ({ open, order })) }}</p>}',
};

test('a @let that its own view and an arrow function read is stored for the arrow function', () => {
  for (const [name, html] of Object.entries(LETS)) {
    const template = designTemplateTransform(html, FILE.replace('.ts', '.html'));
    const { code } = transformAngularFileSync(
      `import { Component } from '@angular/core';\n@Component({ selector: 'x', template: ${JSON.stringify(template)} })\nexport class X {}`,
      'x.ts',
      {},
      null,
    );
    assert.match(code, /ɵɵstoreLet\(/u, name);
    assert.doesNotMatch(code, /ɵɵreadContextLet\(\)/u, name);
  }
});

test('an arrow parameter or a block variable with the name of a @let stays as written', () => {
  const html =
    '@let row = names();<i>{{ row }}</i>{{ stock().map((row) => row.id) }}@for (row of stock(); track row) {{{ names().map((n) => row.id + n) }}}';
  assert.equal(designTemplateTransform(html, FILE.replace('.ts', '.html')), html);
});
