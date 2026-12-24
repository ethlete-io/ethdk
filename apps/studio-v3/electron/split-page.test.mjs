import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { splitFilesOf, splitSectionsOf } from './split-page.mjs';

const HTML = `<header data-section="Übersicht" class="top"><p class="grid">A</p></header>
<main>@if (open()) {<section data-section="orders" data-name="Orders" class="box">@let rows = [1, 2];
@for (row of rows; track row) {<p class="cell" [class.wide]="$first">{{ row }} {{ unit }}</p>}<input #q /></section>}
<section data-section="orders" class="box"><button (click)="reset($event)">x</button><article data-section="inner">{{ this.unit }}</article></section></main>`;
const CSS = '.box .grid { gap: 1px; } .wide { width: 2px; } .cell { color: red; } .top { margin: 0; }';

test('every section becomes an element, also in a block or in another section, and its markup is cut unchanged', () => {
  const { html, elements } = splitSectionsOf({ html: HTML, css: CSS });
  assert.deepEqual(
    elements.map(({ id, name, tag }) => [id, name, tag]),
    [
      ['uebersicht', 'Übersicht', 'header'],
      ['orders', 'Orders', 'section'],
      ['orders-2', 'orders', 'section'],
      ['inner', 'inner', 'article'],
    ],
  );
  assert.match(
    html,
    /@if \(open\(\)\) \{<section studio-element-orders data-section="orders" data-name="Orders" class="box"><\/section>\}/u,
  );
  assert.match(elements[2].html, /<article studio-element-inner data-section="inner"><\/article>$/u);
  let whole = html;
  for (const { id, html: inner } of elements)
    whole = whole.replace(new RegExp(` studio-element-${id}( [^>]*>)`, 'u'), (_, rest) => rest + inner);
  assert.equal(whole, HTML);
});

test('a section names what it reads from outside itself, not its own variables', () => {
  const { elements } = splitSectionsOf({ html: HTML, css: CSS });
  assert.deepEqual(
    elements.map(({ crossing }) => crossing),
    [[], ['unit'], ['reset', 'unit'], ['unit']],
  );
});

test('a class bound on an element keeps its rule, a class only the page declares stays declared', () => {
  const { elements } = splitSectionsOf({ html: HTML, css: CSS });
  assert.match(elements[1].css, /\.wide \{ width: 2px; \}/u);
  assert.match(elements[0].css, /:where\(\.grid\) \{\}/u);
});

test('a rule for what a binding, the browser or an SDK host sets on an element goes to the section of that element', () => {
  const { css, elements } = splitSectionsOf({
    html: `<nav data-section="a"><a [attr.aria-current]="page">x</a><i [class]="kind">y</i></nav>
<main data-section="b"><details><p>x</p></details><button et-button class="go">y</button></main>`,
    css: `[aria-current="page"] { color: red; } .kind-a { top: 0; } details[open] p { left: 0; } .go.et-button { right: 0; } .none p { bottom: 0; }`,
  });
  assert.equal(css, '.none p { bottom: 0; }');
  assert.match(elements[0].css, /^\[aria-current="page"\] \{ color: red; \} \.kind-a \{ top: 0; \}/u);
  assert.match(elements[1].css, /details\[open\] p \{ left: 0; \} \.go\.et-button \{ right: 0; \}$/u);
});

test('the split files name the page and tag of each element, and no element takes the folder of another page', () => {
  const { files, crossing } = splitFilesOf({ html: HTML, css: CSS }, { page: 'home', taken: ['orders'] });
  assert.deepEqual(JSON.parse(files['pages/home/page.json']), { free: true, split: true });
  assert.deepEqual(JSON.parse(files['elements/orders-2/orders-2.json']), {
    name: 'Orders',
    page: 'home',
    tag: 'section',
  });
  assert.match(files['pages/home/page.html'], /studio-element-orders-2/u);
  assert.match(files['elements/orders-2/orders-2.css'], /\.cell/u);
  assert.ok(!Object.keys(files).some((path) => path.startsWith('elements/orders/')));
  assert.deepEqual(crossing, ['orders-2', 'orders-3', 'inner']);
});

test('a section that cannot be cut stays as markup where it is, and the rest of the page is still cut', () => {
  const html = `<main><section data-section="offers"><p class="price">1</p></section>
<div ngNonBindable><section data-section="raw"><p class="price">{{ a }}</p></section></div>
<button et-button data-section="order"><b class="price">x</b></button>
<svg><g data-section="chart"><path d="M0 0" /></g></svg>
@for (row of rows(); track $index) {<section data-section="row"><p class="price">2</p></section>}</main>`;
  const {
    html: page,
    css,
    elements,
    uncut,
  } = splitSectionsOf({ html, css: 'section { gap: 1px; } .price { top: 0; }' });
  assert.deepEqual(
    elements.map(({ id }) => id),
    ['offers', 'row'],
  );
  assert.deepEqual(uncut, ['raw', 'order', 'chart']);
  assert.equal(
    page,
    html
      .replace(
        '<section data-section="offers"><p class="price">1</p>',
        '<section studio-element-offers data-section="offers">',
      )
      .replace('<section data-section="row"><p class="price">2</p>', '<section studio-element-row data-section="row">'),
  );
  assert.match(css, /\.price/u);
  assert.doesNotMatch(css, /:where\(\[data-section\]\)/u);
});

const partsOf = (html) => {
  const split = splitSectionsOf({ html, css: '' });

  return { page: split.html, ...Object.fromEntries(split.elements.map((element) => [element.id, element])) };
};

test('a @let another section reads moves with what it reads to the start of its view and is passed down', () => {
  const { page, tools, stock, row } = partsOf(`<h1>Tools</h1>
<nav data-section="tools">@let unit = 'kg';
@let rows = [1, 2].map((unit2) => unit2 + unit);
@let own = 1;{{ own }}</nav>
@if (open) {<main data-section="stock">@for (row of rows; track row) {<p data-section="row">{{ rows.length }}</p>}</main>}`);
  assert.equal(
    page,
    `@let unit = 'kg';@let rows = [1, 2].map((unit2) => unit2 + unit);<h1>Tools</h1>
<nav studio-element-tools data-section="tools"></nav>
@if (open) {<main studio-element-stock [rowsIn]="rows" data-section="stock"></main>}`,
  );
  assert.equal(tools.html, '\n\n@let own = 1;{{ own }}');
  assert.equal(tools.source, undefined);
  assert.match(
    stock.html,
    /^@let rows = rowsIn\(\);@for .*<p studio-element-row \[rowsIn\]="rows" data-section="row">/u,
  );
  assert.equal(stock.source, 'export class Element {\n  rowsIn = input.required<unknown>();\n}\n');
  assert.equal(row.html, '@let rows = rowsIn();{{ rows.length }}');
  assert.deepEqual([tools.crossing, stock.crossing, row.crossing], [[], [], []]);
});

test('a @let of a block moves only to the start of that block', () => {
  const { page, a, b } = partsOf(
    `@for (club of [1, 2]; track club) {<p data-section="a">@let name = club + 1;{{ name }}</p><p data-section="b">{{ name }}</p>}`,
  );
  assert.match(
    page,
    /^@for \(club of \[1, 2\]; track club\) \{@let name = club \+ 1;<p studio-element-a \[nameIn\]="name"/u,
  );
  assert.deepEqual([a.html, b.html], ['@let name = nameIn();{{ name }}', '@let name = nameIn();{{ name }}']);
  assert.deepEqual([a.crossing, b.crossing], [[], []]);
});

test('a #ref another section uses in a listener is given up through the sections around it and passed down', () => {
  const {
    page,
    head,
    shop,
    'shop-search': search,
  } = partsOf(
    `<header data-section="head"><button (click)="field.focus()">x</button></header>
<main data-section="shop"><form data-section="shop search"><input #field /></form></main>{{ field.value }}`,
  );
  assert.equal(
    page,
    `@let field = shopElement.field();<header studio-element-head [fieldIn]="field" data-section="head"></header>
<main studio-element-shop #shopElement data-section="shop"></main>{{ field.value }}`,
  );
  assert.equal(head.html, '@let field = fieldIn();<button (click)="field?.focus()">x</button>');
  assert.match(shop.html, /^<form studio-element-shop-search #shopSearchElement data/u);
  assert.match(shop.source, /shopSearchElementQuery = viewChild<any>\('shopSearchElement'\);/u);
  assert.match(shop.source, /field = computed\(\(\) => this\.shopSearchElementQuery\(\)\?\.field\(\)\);/u);
  assert.match(search.source, /field = computed\(\(\) => this\.fieldQuery\(\)\?\.nativeElement\);/u);
  assert.equal(search.html, '<input #field />');
  assert.deepEqual([head.crossing, shop.crossing, search.crossing], [[], [], []]);
});

test('a #ref whose value another section shows, writes or hands on is connected', () => {
  for (const [use, taken] of [
    ['{{ field.value }}', '{{ field?.value }}'],
    [`<button (click)="field.value = ''">x</button>`, `<button (click)="field && (field.value = '')">x</button>`],
    [`<b (click)="[1].includes(field)"></b>`, `<b (click)="field && [1].includes(field)"></b>`],
  ]) {
    const { page, a, b } = partsOf(
      `<p data-section="a">${use}</p><p data-section="b"><input #field />{{ field.value }}</p>`,
    );
    assert.match(page, /^@let field = bElement\.field\(\);<p studio-element-a \[fieldIn\]="field"/u);
    assert.equal(a.html, `@let field = fieldIn();${taken}`);
    assert.deepEqual([a.crossing, b.crossing], [[], []]);
  }
});

test('a section stays as markup when another one shows an element whose value a binding sets, not when a listener reads it', () => {
  const html = (use) =>
    `<p data-section="a">${use}</p><div data-section="b"><p data-section="c"><input #field [value]="1" /></p></div><p data-section="d">{{ field.value }}</p>`;
  const shown = splitSectionsOf({ html: html(''), css: '' });
  assert.deepEqual(shown.uncut, ['b', 'c']);
  assert.match(shown.html, /<input #field \[value\]="1" \/>.*<p studio-element-d \[fieldIn\]="field"/u);
  const listened = html('<i (click)="field.focus()"></i>').replace('{{ field.value }}', '');
  assert.deepEqual(splitSectionsOf({ html: listened, css: '' }).uncut, []);
});

test('the variables of the blocks around a section are passed down to it, also through a section between', () => {
  const { page, aisle, shelf } = partsOf(
    `@for (row of [[1], [2]]; track $index; let last = $last) {<ul data-section="aisle">@if (row[0]; as tool) {<li data-section="shelf" [title]="tool">{{ $index }}{{ last }}{{ tool }}{{ row.length }}</li>}</ul>}`,
  );
  assert.match(
    page,
    /<ul studio-element-aisle \[rowIn\]="row" \[\$indexIn\]="\$index" \[lastIn\]="last" data-section="aisle"><\/ul>\}$/u,
  );
  assert.match(
    aisle.html,
    /<li studio-element-shelf (?=.*\[toolIn\]="tool")(?=.*\[\$indexIn\]="\$index").* \[title\]="tool"><\/li>\}$/u,
  );
  assert.match(shelf.html, /@let \$index = \$indexIn\(\);/u);
  assert.match(shelf.source, /\$indexIn = input\.required<unknown>\(\);/u);
  assert.deepEqual([aisle.crossing, shelf.crossing], [[], []]);
});

test('what is read at the place of a component is an input of the section around it, not of the place', () => {
  const { shop, 'split-place-0': place } = partsOf(
    `@for (tool of [1]; track tool) {<ul data-section="shop"><li data-section="split-place-0">{{ tool }}</li></ul>}`,
  );
  assert.equal(shop.html, '@let tool = toolIn();<li studio-element-split-place-0 data-section="split-place-0"></li>');
  assert.equal(place.source, undefined);
});

test('a variable of a block inside the section stays its own, also one with the name of a block around it', () => {
  const { page, club } = partsOf(
    `@for (member of [1]; track member) {<p data-section="club">@for (member of [2]; track member) {{{ member }}{{ $index }}}</p>}`,
  );
  assert.doesNotMatch(page, /In\]/u);
  assert.equal(club.source, undefined);
});

test('a section with a #ref on its own tag is cut: links and buttons of other sections still get the element', () => {
  const { page, menu, list, bar } = partsOf(
    `<nav data-section="menu"><a (click)="list.scrollIntoView()">x</a></nav>
<section #list data-section="list"><p>y</p></section><p data-section="bar"><b (click)="list.focus()"></b></p>`,
  );
  assert.equal(
    page,
    `@let list = listElement.list();<nav studio-element-menu [listIn]="list" data-section="menu"></nav>
<section studio-element-list #listElement  data-section="list"></section><p studio-element-bar [listIn]="list" data-section="bar"></p>`,
  );
  assert.equal(menu.html, '@let list = listIn();<a (click)="list.scrollIntoView()">x</a>');
  assert.equal(bar.html, '@let list = listIn();<b (click)="list.focus()"></b>');
  assert.equal(list.html, '<p>y</p>');
  assert.match(list.source, /listHost = inject\(ElementRef\)\.nativeElement;\n {2}list = \(\) => this\.listHost;/u);
});

test('a section whose own tag holds what other sections show is cut: a @let of the page and the section itself read it', () => {
  const { page, head, rows } = partsOf(
    `@let word = $any(state).word || '';<header #state data-section="head"><input (input)="$any(state).word = 'a'" /></header><p data-section="rows">{{ word }}</p>`,
  );
  assert.equal(
    page,
    `@let state = headElement.state();@let word = $any(state).word || '';<header studio-element-head #headElement  data-section="head"></header><p studio-element-rows [wordIn]="word" data-section="rows"></p>`,
  );
  assert.equal(head.html, `@let state = stateHost;<input (input)="$any(state).word = 'a'" />`);
  assert.equal(rows.html, '@let word = wordIn();{{ word }}');
});

test('a section stays as markup when the #ref on its tag names a directive or the class of the page looks for it', () => {
  const uncutOf = (tag, source) =>
    splitSectionsOf({ html: `<form ${tag} data-section="a"></form>`, css: '', source }).uncut;
  assert.deepEqual(uncutOf('#f="ngForm"'), ['a']);
  assert.deepEqual(uncutOf('#f', "export class Page { f = viewChild('f'); }"), ['a']);
  assert.deepEqual(uncutOf('#f'), []);
});

for (const id of ['tischlerei', 'lagerleitstand'])
  test(`${id}: an attribute directive of the SDK on the tag of a section stays there, and the same files are cut`, async () => {
    const file = new URL(`./fixtures/split-pages/${id}/pages/start/layouts-round-1/seite`, import.meta.url);
    const [html, css, source] = await Promise.all(
      ['html', 'css', 'component.ts'].map((extension) => readFile(`${file.pathname}.${extension}`, 'utf8')),
    );
    const plain = splitSectionsOf({ html, css, source });
    const attribute = ' etProvideSurface="card"';
    const surfaced = splitSectionsOf({
      html: html.replace(/ data-section="/gu, `${attribute}$&`),
      css,
      source,
    });

    assert.deepEqual(surfaced.reasons, []);
    assert.equal(surfaced.html.split(attribute).length - 1, plain.html.split(' data-section="').length - 1);
    assert.deepEqual(
      surfaced.elements.map((part) => ({ ...part, html: part.html.replaceAll(attribute, '') })),
      plain.elements,
    );
    assert.equal(surfaced.html.replaceAll(attribute, ''), plain.html);
    assert.equal(surfaced.css, plain.css);
  });

test('a section stays as markup when an SDK component draws its tag or a directive on it looks for its content', () => {
  const uncutOf = (tag) =>
    splitSectionsOf({ html: `<${tag} data-section="a"><p>x</p></${tag.split(' ')[0]}>`, css: '' }).uncut;
  assert.deepEqual(uncutOf('button et-button'), ['a']);
  assert.deepEqual(uncutOf('section etCarousel'), ['a']);
  assert.deepEqual(uncutOf('section etProvideSurface="card" etCarousel'), ['a']);
  assert.deepEqual(uncutOf('section etProvideColor="brand"'), []);
});

test('the class of a section that takes or gives a name is written beside its markup', () => {
  const { files, crossing } = splitFilesOf({
    html: `<p data-section="a"><input #field /></p><p data-section="b"><i (click)="field.focus()"></i></p><p data-section="c"></p>`,
    css: '',
  });
  assert.deepEqual(
    Object.keys(files).filter((path) => path.endsWith('.ts')),
    ['elements/a/a.component.ts', 'elements/b/b.component.ts'],
  );
  assert.deepEqual(crossing, []);
});

test('the class of the page is the exported one, also with the component of a dialog above it or below it', () => {
  const dialog = "@Component({ selector: 'app-frage', template: '' })\nclass Frage { protected ja = false; }";
  const page = 'export class Seite { protected zahl = 0; protected oeffnen() {} }';
  const html =
    '<p data-section="a" (click)="oeffnen()"><b (click)="oeffnen()"></b></p><p data-section="b">{{ zahl }}</p>';
  for (const source of [`${dialog}\n${page}`, `${page}\n${dialog}`, page]) {
    const { uncut, elements } = splitSectionsOf({ html, css: '', source });
    assert.deepEqual([uncut, elements.map(({ id }) => id)], [[], ['a', 'b']]);
    assert.match(elements[1].source, /zahlIn/u);
  }
});
