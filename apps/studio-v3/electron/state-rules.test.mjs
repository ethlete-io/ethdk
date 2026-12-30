import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { markStates } from '../src/canvas/browser-states.ts';
import { placesInState, placesWithRule } from '../src/canvas/state-rules.ts';

const PLACES = {
  '.zeile[h]:hover': ['.zeile[h]'],
  '.zeile:hover > .bild': ['.zeile'],
  '.liste > .zeile:hover:not(.leer) b': ['.liste > .zeile:not(.leer)'],
  '.a:hover, .b .c:hover': ['.a', '.b .c'],
  '.taste:is(:hover, :focus)': ['.taste'],
  '.taste:not(:hover)': ['.taste'],
  '.bild:is(:where(.group):hover *)': [':where(.group)'],
  '.liste > :hover': ['.liste > *'],
  ':hover': ['*'],
  '.rot\\:hover, .a:focus-visible': [],
};

for (const [selector, places] of Object.entries(PLACES))
  test(`${selector} names what the pointer is over`, () => assert.deepEqual(placesInState(selector, 'hover'), places));

test('a style sheet of another origin, whose rules the browser keeps closed, hides no other', () => {
  const closed = {
    get cssRules() {
      throw new DOMException('Cannot access rules', 'SecurityError');
    },
  };
  const open = { cssRules: [{ selectorText: '.zeile:hover' }] };
  assert.deepEqual(placesWithRule({ styleSheets: [closed, open] }, 'hover'), ['.zeile']);
});

const renderer = {
  setAttribute: (element, name, value) => element.setAttribute(name, value),
  removeAttribute: (element, name) => element.removeAttribute(name),
};
const HOLDING = {
  'a row that holds a button': { css: '.zeile:hover { color: red; }', inner: '<button></button>' },
  'a row and the button in it': {
    css: '.zeile:hover { color: red; } button:hover { color: blue; }',
    inner: '<button></button>',
  },
  'a row that holds a closed button': { css: '.zeile:hover { color: red; }', inner: '<button disabled></button>' },
};

for (const [name, { css, inner }] of Object.entries(HOLDING))
  test(`${name} shows its own look under the pointer`, () => {
    const { window } = new JSDOM(
      `<style>${css}</style><main><div data-studio-alone><div data-use-when=":hover"><p class="zeile" data-use>${inner}</p></div></div></main>`,
    );
    window.Element.prototype.checkVisibility = () => true;
    const host = window.document.querySelector('main');
    markStates(host, { component: 'studio-component-zeile', renderer });
    assert.match(host.querySelector('.zeile').getAttribute('data-studio-force') ?? '', /\bhover\b/u);
  });
