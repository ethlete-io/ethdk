import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinedCssOf, splitComponentsOf } from './split-components.mjs';

const pageOf = (body) => `<section data-section="list" data-name="List">${body}</section>`;
const cell = (title, extra = '') => `<li class="cell"><h3>${title}</h3><p>Text ${title}</p>${extra}</li>`;
const summaryOf = ({ components }) => components.map(({ id, uses, inputs }) => [id, uses, inputs]);

test('places built alike become one component, their differences inputs, a missing piece an @if', () => {
  const html = pageOf(`<ul class="row">${cell('One', '<b class="mark">New</b>')}${cell('Two')}</ul>`);
  const split = splitComponentsOf({ html, css: '.row { gap: 4px; } .cell { color: red; } .cell h3 { margin: 0; }' });
  assert.deepEqual(summaryOf(split), [['cell', 2, ['titel', 'text', 'mitmark']]]);
  const [{ html: markup, css }] = split.components;
  assert.equal(markup, '<h3>{{ titel() }}</h3><p>{{ text() }}</p>@if (mitmark()) {<b class="mark">New</b>}');
  assert.match(css, /:host\(\.cell\) h3 \{ margin: 0 \}/u);
  assert.match(
    split.elements[0].html,
    /<li studio-component-cell titel="Two" text="Text Two" \[mitmark\]="false" class="cell"><\/li>/u,
  );
  assert.doesNotMatch(split.elements[0].css, /h3/u);
});

test('rows of a component inside another one are passed as a list', () => {
  const box = (title, cells) =>
    `<div class="box"><h2>${title}</h2><ul class="row">${cells.map((one) => cell(one)).join('')}</ul></div>`;
  const split = splitComponentsOf({
    html: pageOf(box('A', ['One', 'Two']) + box('B', ['Three', 'Four', "Five's"])),
    css: '',
  });
  assert.deepEqual(summaryOf(split), [
    ['cell', 5, ['titel', 'text']],
    ['box', 2, ['titel', 'eintraege']],
  ]);
  assert.match(
    split.components[1].html,
    /@for \(eintrag of eintraege\(\); track \$index\) \{<li studio-component-cell/u,
  );
});

test('a row of a loop is a component, what it reads from outside an input and its event an output', () => {
  const row = '<li class="cell"><b>{{ price(one.cost) }}</b><i>x</i><button (click)="add(one)">Add</button></li>';
  const split = splitComponentsOf({ html: pageOf(`@for (one of all; track one) {${row}}`), css: '' });
  assert.deepEqual(summaryOf(split), [['cell', 1, ['text', 'beiclick']]]);
  assert.match(split.elements[0].html, /\[text\]="price\(one\.cost\)" \(beiclick\)="add\(one\)"/u);
});

test('single buttons and once used pieces stay; wrong agent data changes nothing, a name is taken', () => {
  const html = pageOf(`<button class="go">A</button><button class="go">B</button>${cell('One')}${cell('Two')}`);
  const names = (agent) => splitComponentsOf({ html, css: '' }, { agent }).components.map(({ name }) => name);
  assert.deepEqual(names({}), ['Cell']);
  assert.deepEqual(names({ names: { nothing: 'X', 'li.cell': 4 }, same: [['li.cell', 'li.gone'], 3] }), ['Cell']);
  assert.deepEqual(names({ names: { 'li.cell': 'Karte' } }), ['Karte']);
});

test('stylesheets of several places keep the order of each', () => {
  assert.equal(
    joinedCssOf(['a { x: 1 } c { x: 3 }', 'a { x: 1 } b { x: 2 } c { x: 3 }']),
    'a { x: 1 }\nb { x: 2 }\nc { x: 3 }',
  );
});
