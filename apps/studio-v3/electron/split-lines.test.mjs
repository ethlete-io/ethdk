import { parseTemplate } from '@angular/compiler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitComponentsOf } from './split-components.mjs';

const pageOf = (cells) => `<section data-section="list" data-name="List"><ul>${cells.join('')}</ul></section>`;
const markupOf = (cells) => {
  const { components } = splitComponentsOf({ html: pageOf(cells), css: '' });
  assert.equal(components.length, 1);

  return components[0].html;
};
/** What Angular draws from a template: its nodes without the places in the source. */
const drawnOf = (html) => {
  const { nodes, errors } = parseTemplate(html, 'part.html');
  assert.equal(errors, null);
  const plain = (node) => {
    if (Array.isArray(node)) return node.map(plain);
    if (!node || typeof node !== 'object') return node;
    if (node.ast && typeof node.source === 'string') return node.source.trim();

    return Object.fromEntries(
      Object.entries(node)
        .filter(([name]) => !/span|^i18n$/iu.test(name))
        .map(([name, value]) => [name, value instanceof Map ? [...value.keys()] : plain(value)]),
    );
  };

  return JSON.stringify(plain(nodes));
};
const drawsAsOneLine = (markup) => assert.equal(drawnOf(markup), drawnOf(markup.replaceAll(/\n */gu, '')));

test('each block and each drawing of a component stands on lines of its own', () => {
  const house = '<svg viewBox="0 0 8 8"><path d="M0 4 4 0 8 4"/></svg>';
  const wheel = '<svg viewBox="0 0 6 6"><circle cx="3" cy="3" r="3"/></svg>';
  const cell = (drawing, extra = '') => `<li class="cell"><div class="top">${drawing}</div><h3>Same</h3>${extra}</li>`;
  const markup = markupOf([cell(house, '<b>New</b>'), cell(wheel), cell(house)]);
  assert.equal(
    markup,
    `<div class="top">
  @switch (zeichnung()) {
    @case ('zeichnung-1') {
      <svg viewBox="0 0 8 8"><path d="M0 4 4 0 8 4"></path></svg>
    }
    @case ('zeichnung-2') {
      <svg viewBox="0 0 6 6"><circle cx="3" cy="3" r="3"></circle></svg>
    }
  }
</div>
<h3>Same</h3>
@if (mitzusatz()) {
  <b>New</b>
}`,
  );
  drawsAsOneLine(markup);
});

test('no line breaks beside a text, where Angular would draw a blank', () => {
  const cell = (one) =>
    `<li class="cell"><p>Up to@if (${one}.a) {<b>now</b>}</p><p>@if (${one}.b) {open} @else {<i>shut</i><i>dark</i>}</p>@for (tag of ${one}.tags; track tag) {{{ tag }}<br>}</li>`;
  const markup = markupOf([cell('first'), cell('second')]);
  assert.match(markup, /<p>Up to@if \([^)]+\(\)\) \{\n {2}<b>now<\/b>/u);
  assert.match(markup, /\) \{open\} @else \{\n/u);
  assert.match(markup, /\{\{\{ tag \}\}<br>\}/u);
  drawsAsOneLine(markup);
});

test('what keeps its blanks gets no line of its own', () => {
  const inside = (one) => `@if (${one}.a) {<b>now</b>} @else {<i>later</i>}`;
  const cell = (one) =>
    `<li class="cell"><pre>${inside(one)}</pre><div ngPreserveWhitespaces><p>${inside(one)}</p></div><p>${inside(one)}</p></li>`;
  const markup = markupOf([cell('first'), cell('second')]);
  assert.match(markup, /<pre>@if [^\n]*<\/pre>/u);
  assert.match(markup, /<div ngPreserveWhitespaces><p>@if [^\n]*<\/p><\/div>/u);
  assert.match(
    markup,
    /<p>\n {2}@if \([^\n]*\) \{\n {4}<b>now<\/b>\n {2}\} @else \{\n {4}<i>later<\/i>\n {2}\}\n<\/p>$/u,
  );
  drawsAsOneLine(markup);
});
