import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';
import { JSDOM } from 'jsdom';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const { code } = transformSync(read('../src/canvas/browser-states.ts'), { loader: 'ts', format: 'esm' });
const { markStates } = await import(`data:text/javascript,${encodeURIComponent(code)}`);

const drawings = read('./agent-prompt.md').split('Studio shows a page and a component also in the conditions')[1];
const ofComponent = drawings.slice(drawings.indexOf('\n- A component:'), drawings.indexOf('\n- A page:'));
const ofPage = drawings.slice(drawings.indexOf('\n- A page:'), drawings.indexOf('\nA section round'));

/** The tag that `when` on a drawing marks, and the states it gets. */
const markedBy = (when) => {
  const { document } = new JSDOM(
    `<main><div data-studio-alone data-when="${when}"><div studio-component-zeile><p>a</p><button>b</button></div></div></main>`,
  ).window;
  const renderer = { setAttribute: (element, name, value) => element.setAttribute(name, value) };
  const { element } = markStates(document.querySelector('main'), { component: 'studio-component-zeile', renderer });

  return {
    tag: element?.outerHTML.match(/^<[^ >]+/u)[0],
    states: element?.getAttribute('data-studio-force').split(' '),
  };
};

test('the canvas takes every state of the browser the prompt names for the drawing of a component', () => {
  const [, first] = ofComponent.match(/`data-when="<selector>(:[a-z-]+)"`/u) ?? [];
  assert.ok(first, 'the prompt names data-when');
  const named = [first, ...[...ofComponent.matchAll(/`(:[a-z-]+)`/gu)].map(([, state]) => state)];
  assert.ok(named.length > 1);
  for (const words of [...named, named.join('')])
    for (const [selector, tag] of [
      ['button', '<button'],
      ['', '<div'],
    ]) {
      const marked = markedBy(`${selector}${words}`);
      assert.equal(marked.tag, tag, `${selector}${words}`);
      for (const state of words.split(':').filter(Boolean)) assert.ok(marked.states.includes(state), words);
    }
});

test('the canvas takes the same states on the drawing of a page, which has no tag of its own', () => {
  assert.ok(ofPage.length);
  assert.match(
    ofComponent,
    /`<page>` tag of a page's drawing takes the same, with the element's `id` as the selector/u,
  );
  const { document } = new JSDOM('<main><section><button>b</button></section></main>').window;
  const host = document.querySelector('main');
  for (const one of host.querySelectorAll('*')) one.checkVisibility = () => true;
  const renderer = { setAttribute: (element, name, value) => element.setAttribute(name, value) };
  const marked = (when) => markStates(host, { component: null, when, renderer }).element;
  assert.equal(marked('button:hover')?.localName, 'button');
  assert.equal(marked(':hover'), null);
});
