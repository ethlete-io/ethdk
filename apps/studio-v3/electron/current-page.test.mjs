import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { markCurrentPage } from '../src/app/current-page.ts';

const renderer = {
  addClass: (element, name) => element.classList.add(name),
  removeClass: (element, name) => element.classList.remove(name),
  setAttribute: (element, name, value) => element.setAttribute(name, value),
  removeAttribute: (element, name) => element.removeAttribute(name),
};

test('without data-page the nav link with the page name is marked, another list stays', () => {
  const { document } = new JSDOM(
    '<nav><a class="is-active">Start</a><a>Sammlung</a></nav><nav><a class="is-active">Alle</a><a>Neu</a></nav>',
  ).window;

  markCurrentPage(document, { pageId: 'sammlung', name: 'Sammlung', renderer });

  assert.deepEqual(
    [...document.querySelectorAll('.is-active')].map((link) => link.textContent),
    ['Sammlung', 'Alle'],
  );
  assert.equal(document.querySelector('[aria-current="page"]').textContent, 'Sammlung');
});
