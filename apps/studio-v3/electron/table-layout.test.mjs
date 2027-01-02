import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { markStates } from '../src/canvas/browser-states.ts';
import { layOutValueTables } from '../src/canvas/sdk-use-rows.ts';
import { BROWSER_COLUMNS, REST, tableCss, tableOf } from './sdk-drawings.mjs';

const renderer = {
  setAttribute: (element, name, value) => element.setAttribute(name, value),
  removeAttribute: (element, name) => element.removeAttribute(name),
  setCssProperty: (element, name, value) => element.style.setProperty(name, value),
};

const tableIn = ({ width, tag, titles, isUse = true }) => {
  const markup = tableOf({
    columns: [{ title: REST }, ...BROWSER_COLUMNS],
    rows: titles.map((title) => ({ id: title, title, values: { title } })),
    isUse,
    cellOf: ({ title }, when) => {
      const state = (attribute) => (when ? ` ${attribute}="${when}"` : '');
      const use = `<${tag} data-use${isUse ? '' : state('data-when')}>${title}</${tag}>`;

      return isUse ? `<div data-use-cell${state('data-use-when')}>${use}</div>` : use;
    },
  });
  const { window } = new JSDOM(
    `<style>${tableCss()}</style><main><div data-drawing data-studio-alone>${markup}</div></main>`,
  );
  const { document } = window;
  const size = { width, room: 1144 };
  const drawing = document.querySelector('[data-drawing]');
  const table = drawing.querySelector('table');
  const cells = [...table.querySelectorAll('td[data-use-column]')];
  const visible = (element) => !element.closest('[data-use-left], [data-use-idle]');
  window.HTMLElement.prototype.checkVisibility = function () {
    return visible(this);
  };
  Object.defineProperty(document.documentElement, 'clientWidth', { get: () => size.room });
  for (const cell of cells) Object.defineProperty(cell, 'offsetWidth', { get: () => (visible(cell) ? size.width : 0) });
  const columns = () => new Set(cells.filter(visible).map((cell) => cell.dataset.useColumn)).size;
  Object.defineProperty(table, 'offsetWidth', {
    get: () => (table.hasAttribute('data-use-stacked') ? size.width : columns() * (size.width + 24) + 72),
  });
  Object.defineProperty(drawing, 'offsetWidth', { get: () => table.offsetWidth + 48 });

  return { drawing, table, cells, host: drawing.parentElement, size };
};

test('warehouse dispatch stacks value cells with one Default and keeps their forced states', () => {
  const { drawing, table, cells, host } = tableIn({ width: 1280, tag: 'button', titles: [REST, 'Cleared'] });
  table.querySelector('[data-use-line="Cleared"]').setAttribute('data-use-left', '');
  const shown = cells.filter((cell) => !cell.closest('[data-use-left]'));
  const usesIn = () => shown.map((cell) => cell.querySelector('[data-use]'));
  const uses = usesIn();
  markStates(host, { component: 'studio-component-dispatch', renderer });
  layOutValueTables(drawing, { renderer });

  assert.ok(table.hasAttribute('data-use-stacked'));
  assert.deepEqual(
    shown.map((cell) => cell.querySelector(':scope > [data-use-cell-title]').textContent),
    ['Default', 'Default · Hover', 'Default · Focus', 'Default · Active'],
  );
  assert.deepEqual(usesIn(), uses);
  assert.deepEqual(
    uses.map((use) => use.getAttribute('data-studio-force')),
    [null, 'hover', 'focus-visible focus focus-within', 'hover active'],
  );
  assert.equal(table.offsetWidth, 1280);

  for (const cell of table.querySelectorAll('[data-use-column=":hover"]')) cell.setAttribute('data-use-left', '');
  layOutValueTables(drawing, { renderer });
  assert.ok(table.hasAttribute('data-use-stacked'));
  assert.ok(table.querySelector('[data-use-line="Default"] [data-use-column=":hover"]').hasAttribute('data-use-left'));

  for (const cell of table.querySelectorAll('[data-use-column^=":"]')) cell.setAttribute('data-use-left', '');
  layOutValueTables(drawing, { renderer });
  assert.equal(table.hasAttribute('data-use-stacked'), false);
});

test('a club roster stacks a row named Hover and writes Hover once for its matching state', () => {
  const { drawing, table, cells } = tableIn({ width: 1280, tag: 'article', titles: ['Hover', 'Home · Junior'] });
  layOutValueTables(drawing, { renderer });

  assert.ok(table.hasAttribute('data-use-stacked'));
  assert.deepEqual(
    cells.map((cell) => cell.querySelector(':scope > [data-use-cell-title]').textContent),
    [
      'Hover · Default',
      'Hover',
      'Hover · Focus',
      'Hover · Active',
      'Home · Junior · Default',
      'Home · Junior · Hover',
      'Home · Junior · Focus',
      'Home · Junior · Active',
    ],
  );
});

test('an intrinsically narrow SDK link keeps its value grid and its column and row headings', () => {
  const { drawing, table, cells } = tableIn({ width: 108, tag: 'a', titles: ['Member', 'Guest'], isUse: false });
  const before = table.outerHTML;
  layOutValueTables(drawing, { renderer });

  assert.equal(table.hasAttribute('data-use-stacked'), false);
  assert.equal(table.outerHTML, before);
  assert.equal(table.offsetWidth, 600);
  assert.deepEqual(
    [...table.querySelectorAll('th')].map((heading) => heading.textContent),
    ['Default', 'Hover', 'Focus', 'Active', 'Member', 'Guest'],
  );
  assert.ok(cells.every((cell) => cell.offsetWidth === 108));
});

test('a table changes its layout with a late width and a new room, and is left alone while both stay', () => {
  const { drawing, table, size } = tableIn({ width: 108, tag: 'article', titles: ['Oak', 'Ash'] });
  let writes = 0;
  const counting = Object.fromEntries(
    Object.entries(renderer).map(([name, write]) => [name, (...args) => (writes++, write(...args))]),
  );
  const isStackedAfter = (change) => {
    Object.assign(size, change);
    layOutValueTables(drawing, { renderer: counting });
    const written = writes;
    layOutValueTables(drawing, { renderer: counting });
    assert.equal(writes, written);

    return table.hasAttribute('data-use-stacked');
  };

  assert.equal(isStackedAfter({}), false);
  assert.equal(isStackedAfter({ width: 1280 }), true);
  assert.equal(isStackedAfter({ room: 4000 }), false);
  assert.equal(isStackedAfter({ room: 1144 }), true);
  assert.equal(isStackedAfter({ width: 108 }), false);
});
