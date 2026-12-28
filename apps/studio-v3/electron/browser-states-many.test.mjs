import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { markStates } from '../src/canvas/browser-states.ts';

const renderer = { setAttribute: (element, name, value) => element.setAttribute(name, value) };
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
