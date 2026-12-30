import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { __unstable__loadDesignSystem } from '@tailwindcss/node';
import { tailwindCssOf } from './tailwind-css.mjs';

const canvas = fileURLToPath(new URL('../src/canvas', import.meta.url));
const design = await __unstable__loadDesignSystem(readFileSync(`${canvas}/design-tailwind.css`, 'utf8'), {
  base: canvas,
});
const movedOf = (html, css, source) =>
  tailwindCssOf({ html, css, source }, { design, tokens: ':root { --brand: #f2a33a; }' });

test('a link with hover, current page and focus ring becomes utilities and keeps its own class', () => {
  const { html, css } = movedOf(
    '<nav><a data-page="a" aria-current="page" class="link is-active py-2">A</a><a data-page="b" class="link py-2">B</a></nav>',
    `.link { color: var(--et-surface-text-muted); }
.link:hover, .link.is-active { color: var(--et-surface-text); }
.link.is-active { font-weight: 600; }
a:focus-visible { outline: 2px solid var(--brand, #f2a33a); outline-offset: 4px; }`,
  );
  assert.equal(css, '');
  const [, first, second] = /class="([^"]*)".*class="([^"]*)"/u.exec(html);
  assert.equal(first.replace(' is-active', ''), second);
  for (const name of [
    'link',
    'text-(--et-surface-text-muted)',
    'hover:text-(--et-surface-text)',
    '[&.is-active]:font-semibold',
    'focus-visible:outline-2',
    'focus-visible:outline-(--brand,#f2a33a)',
    'focus-visible:outline-offset-4',
  ])
    assert.ok(second.split(' ').includes(name), name);
});

test('a row grid with a phone layout, a line and a rule for its children moves', () => {
  const { html, css } = movedOf(
    '<div class="row"><p>x</p></div>',
    `.row { display: grid; grid-template-columns: minmax(0, 1.4fr) 8.8rem; padding: var(--space-4) var(--space-5); border-bottom: 1px solid var(--line); }
.row p { margin: 0; }
@media (max-width: 767.98px) { .row { padding: var(--space-4); } }`,
  );
  assert.equal(css, '');
  assert.match(html, /<p class="m-0">/u);
  for (const name of [
    'grid-cols-[minmax(0,1.4fr)_8.8rem]',
    'px-(--space-5)',
    'py-(--space-4)',
    'border-b',
    'border-b-(--line)',
    'max-md:p-(--space-4)',
  ])
    assert.ok(html.includes(` ${name}`), name);
});

test('a utility the css always beat is dropped, one that still applies stays', () => {
  const { html } = movedOf(
    '<p class="note p-4 text-(--old) max-md:hidden">x</p>',
    '.note { color: var(--brand); display: grid; }',
  );
  assert.doesNotMatch(html, /--old|max-md:hidden/u);
  assert.match(html, /p-4/u);
});

test('a rule stays whole when a later rule it beats stays css', () => {
  const css = '.box.wide { width: 40rem; }\n.box:not(i) { width: 10rem; }\n';
  const given = '<div class="shelf"><div class="box wide">x</div></div>';
  assert.deepEqual(movedOf(given, css), { html: given, css });
});

test('what utilities cannot say stays css', () => {
  for (const [html, css] of [
    ['<div class="card"><i>x</i></div>', '.card:has(i) { color: red; }\n'],
    ['<div class="card">x</div>', '.card { mask-image: linear-gradient(red, blue); }\n'],
    ['<div class="card">x</div>', '.card { color: red !important; }\n'],
    ['<div class="card">x</div>', '.card { --glow: red; }\n'],
    ['<div class="card">x</div>', '.card { background: linear-gradient(red, blue), var(--brand); }\n'],
    ['<div class="grid">x</div>', '.grid { color: red; }\n'],
    ['<div class="card">x</div>', '.gone { color: red; }\n'],
  ])
    assert.deepEqual(movedOf(html, css), { html, css });
});

test('a class a script sets stays a state', () => {
  const { html } = movedOf('<b class="name">x</b>', '.name.miss { opacity: 0.14; }', "el.classList.toggle('miss')");
  assert.match(html, /class="name \[&\.miss\]:opacity-14"/u);
});

test('a class bound on one element is a state of that element only', () => {
  const { html, css } = movedOf(
    '<table><tr><th>a</th></tr><tr [class.on]="isOn"><td>b</td></tr></table>',
    'tr.on { opacity: 0.5; }',
  );
  assert.equal(css, '');
  assert.equal(
    html,
    '<table><tr><th>a</th></tr><tr class="[&.on]:opacity-50" [class.on]="isOn"><td>b</td></tr></table>',
  );
});

test('a rule that names no element stays off what the SDK styles, a named one moves to it', () => {
  const html = '<p>x</p><button et-button>y</button>';
  assert.equal(movedOf(html, '* { opacity: 0.5; }').html, '<p class="opacity-50">x</p><button et-button>y</button>');
  assert.equal(
    movedOf(html, 'button { opacity: 0.5; }').html,
    '<p>x</p><button class="opacity-50" et-button>y</button>',
  );
});
