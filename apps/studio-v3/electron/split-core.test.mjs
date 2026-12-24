import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitComponentsOf } from './split-components.mjs';

const pageOf = (inner) => `<section data-section="one" data-name="One">${inner}</section>`;
const partOf = (html) => splitComponentsOf({ html: pageOf(html), css: '' });
const picture = (label, more = '') => `<img class="${more || 'plain'}" src="assets/${label}.png" alt="${label}">`;

test('places that share only rows of another number stay apart, no place gets a component it draws nothing of', () => {
  const block = `<span class="box">${picture('a', 'wide')}<i class="veil"></i><b>A</b></span>`;
  const stack = `<span class="box">${picture('c', 'left')}${picture('d', 'right')}${picture('e', 'front')}</span>`;
  const { components } = partOf(
    `<ul><li data-component="Erster">${block}<h3>A</h3><p>B</p></li></ul><ol><li data-component="Zweiter"><h4>C</h4>${stack}<em>D</em><p>E</p></li></ol>`,
  );
  assert.deepEqual(
    components.map(({ id }) => id),
    ['erster', 'zweiter'],
  );
  for (const { html } of components) assert.doesNotMatch(html, /@if|@for/u);
});

test('a title and rows of any number are one component', () => {
  const group = (title, names) =>
    `<div class="group"><h3>${title}</h3><ul>${names.map((name) => `<li><b>${name}</b></li>`).join('')}</ul></div>`;
  const { components } = partOf(group('A', ['x', 'y']) + group('B', ['x', 'y', 'z']));
  assert.deepEqual(
    components.map(({ id, uses }) => [id, uses]),
    [['group', 2]],
  );
});

test('rows that are the same fixed values at every place stay in the markup', () => {
  const row = (name) => `<li class="row"><h4>${name}</h4><p>=${name}</p></li>`;
  const card = (title) => `<div class="card"><h2>${title}</h2><ul>${['x', 'y', 'z'].map(row).join('')}</ul></div>`;
  const { components } = partOf(card('A') + card('B'));
  const outer = components.find(({ id }) => id === 'card');
  assert.deepEqual(
    outer.slots.map(({ type }) => type),
    ['text'],
  );
  assert.equal(outer.html.match(/studio-component-row/gu).length, 3);
});

test('a component nothing else uses is built anew without an unmarked place it shares nothing with', () => {
  const css = '.card { padding: 4px; }';
  const place = (inner, mark = '') => `<div class="card"${mark}>${inner}</div>`;
  const marked = (inner) => place(inner, ' data-component="Karte"');
  const texts = (label) => `<h3>${label}</h3><p>=${label}</p>`;
  const old = (label) => marked(`<span class="box">${picture(label)}<i class="veil"></i></span>${texts(label)}`);
  const known = splitComponentsOf({ html: pageOf(old('a') + old('b')), css }).components;
  const { elements, widened } = splitComponentsOf(
    { html: pageOf(marked(`${picture('c')}<h4>C</h4>`) + place(texts('D'))), css },
    { known: known.map((one) => ({ ...one, isUnused: true })) },
  );
  assert.deepEqual(
    widened.map(({ id }) => id),
    ['karte'],
  );
  assert.doesNotMatch(widened[0].html, /@if/u);
  assert.equal(elements[0].html.match(/studio-component-karte/gu).length, 1);
});
