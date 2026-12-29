import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { markStates } from '../src/canvas/browser-states.ts';

const renderer = {
  setAttribute: (element, name, value) => element.setAttribute(name, value),
  removeAttribute: (element, name) => element.removeAttribute(name),
};
const PRODUCTS = {
  tischlerei: { part: 'button', states: [':hover', ':focus-visible', ':active'] },
  lagerleitstand: { part: 'input', states: [':focus', ':hover'] },
};

const hostOf = (html) => new JSDOM(`<main>${html}</main>`).window.document.querySelector('main');
const forcedIn = (host, selector) =>
  [...host.querySelectorAll(selector)].map((one) => one.getAttribute('data-studio-force'));

for (const [name, { part, states }] of Object.entries(PRODUCTS))
  test(`${name}: each element of a drawing that names a state gets that one, the others stay at rest`, () => {
    const cells = states.map((state) => `<p><${part} data-when="${state}"></${part}></p>`).join('');
    const host = hostOf(`<div data-studio-alone data-drawing="Alle"><p><${part}></${part}></p>${cells}</div>`);
    const named = markStates(host, { component: 'studio-x', renderer });
    assert.equal(named.all.length, states.length);
    const forced = forcedIn(host, part);
    assert.equal(forced[0], null);
    states.forEach((state, index) => assert.ok(forced[index + 1].split(' ').includes(state.slice(1))));
    assert.equal(new Set(forced).size, states.length + 1);
  });

test('a drawing that names one state on its top element still forces the component, and one it does not hold is told', () => {
  const host = hostOf('<div data-studio-alone data-when=":hover"><b studio-x></b><i></i></div>');
  assert.equal(markStates(host, { component: 'studio-x', renderer }).element, host.querySelector('b'));
  assert.deepEqual(forcedIn(host, 'b, i'), ['hover', null]);

  const wrong = hostOf('<div data-studio-alone><b data-when=":hover"></b><i data-when="a:hover"></i></div>');
  const named = markStates(wrong, { component: 'studio-x', renderer });
  assert.deepEqual([named.words, named.element], ['a:hover', null]);
});

for (const [name, { inner, operated, forced }] of Object.entries({
  tischlerei: { inner: '<label>Holz</label><p tabindex="0"></p>', operated: 'p', forced: 'hover active' },
  lagerleitstand: {
    inner: '<button disabled></button><span><input></span>',
    operated: 'input',
    forced: 'hover active focus-visible focus focus-within',
  },
}))
  test(`${name}: a row of a use forces what a person operates in it, and one with nothing to operate is hidden`, () => {
    const row = (content) => `<div data-use-row data-use-when=":hover:active"><x-use data-use>${content}</x-use></div>`;
    const host = hostOf(`<div data-studio-alone>${row(inner)}${row('<b></b>')}</div>`);
    host.ownerDocument.defaultView.Element.prototype.checkVisibility = () => true;
    const named = markStates(host, { component: 'sdk-x', renderer });
    const [used, idle] = host.querySelectorAll('[data-use-row]');
    assert.deepEqual(
      named.all.map(({ element }) => element),
      [used.querySelector(operated)],
    );
    assert.deepEqual(forcedIn(host, operated), [forced]);
    assert.deepEqual(
      [used, idle].map((one) => one.hasAttribute('data-use-idle')),
      [false, true],
    );

    idle.querySelector('b').tabIndex = 0;
    markStates(host, { component: 'sdk-x', renderer });
    assert.ok(!idle.hasAttribute('data-use-idle'));
  });

test('a column of a table of uses is hidden only when none of its uses has anything to operate', () => {
  const lineOf = (content) =>
    `<tr data-use-line="${content}"><td data-use-column=":hover"><div data-use-cell data-use-when=":hover"><x-use data-use>${content}</x-use></div></td></tr>`;
  const tableOf = (...contents) =>
    `<table data-use-table><tbody><tr><th data-use-column=":hover">Hover</th></tr>${contents.map(lineOf).join('')}</tbody></table>`;
  const host = hostOf(`<div data-studio-alone>${tableOf('<b></b>', '<input>')}${tableOf('<b></b>', '<i></i>')}</div>`);
  host.ownerDocument.defaultView.Element.prototype.checkVisibility = () => true;
  markStates(host, { component: 'sdk-x', renderer });
  assert.deepEqual(
    [...host.querySelectorAll('th')].map((one) => one.hasAttribute('data-use-idle')),
    [false, true],
  );
});
