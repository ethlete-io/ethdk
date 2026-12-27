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

const textsOf = (document, selector) => [...document.querySelectorAll(selector)].map((link) => link.textContent);

test('every data-page link is marked alike, inside a nav or not, with the class it names', () => {
  const { document } = new JSDOM(
    '<div><a data-page="start" data-current="hier" class="hier">Start</a><a data-page="kontakt" data-current="hier">Kontakt</a></div>' +
      '<nav><a data-page="start">Home</a><a data-page="kontakt">Schreib uns</a></nav>',
  ).window;

  markCurrentPage(document, { pageId: 'kontakt', renderer });

  assert.deepEqual(textsOf(document, '.hier'), ['Kontakt']);
  assert.deepEqual(textsOf(document, '[aria-current="page"]'), ['Kontakt', 'Schreib uns']);
  assert.equal(document.querySelector('a').hasAttribute('class'), false);
});

test('a link without data-page is never marked, whatever its text or class', () => {
  const html = '<nav><a class="is-active">Start</a><a>Sammlung</a></nav>';
  const { document } = new JSDOM(html).window;

  markCurrentPage(document, { pageId: 'sammlung', renderer });

  assert.equal(document.body.innerHTML, html);
});

test('a link to a place on the open page is no link to the page itself', () => {
  const { document } = new JSDOM(
    '<nav><a data-page="start" href="#">Start</a><a data-page="start" href="#zeiten">Zeiten</a><a data-page="start" href="#preise" aria-current="true">Preise</a></nav>',
  ).window;

  markCurrentPage(document, { pageId: 'start', renderer });

  assert.deepEqual(textsOf(document, '[aria-current="page"]'), ['Start']);
  assert.deepEqual(textsOf(document, '[aria-current="true"]'), ['Preise']);
});
