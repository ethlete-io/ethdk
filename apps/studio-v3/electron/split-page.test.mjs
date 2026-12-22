import assert from 'node:assert/strict';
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
<studio-repeat count="3"><section data-section="row"><p class="price">2</p></section></studio-repeat></main>`;
  const {
    html: page,
    css,
    elements,
    uncut,
  } = splitSectionsOf({ html, css: 'section { gap: 1px; } .price { top: 0; }' });
  assert.deepEqual(
    elements.map(({ id }) => id),
    ['offers'],
  );
  assert.deepEqual(uncut, ['raw', 'order', 'chart', 'row']);
  assert.equal(
    page,
    html.replace(
      '<section data-section="offers"><p class="price">1</p>',
      '<section studio-element-offers data-section="offers">',
    ),
  );
  assert.match(css, /\.price/u);
  assert.doesNotMatch(css, /:where\(\[data-section\]\)/u);
});
