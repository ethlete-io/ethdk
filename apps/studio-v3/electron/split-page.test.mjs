import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitSectionsOf } from './split-page.mjs';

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
