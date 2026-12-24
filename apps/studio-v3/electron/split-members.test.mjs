import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitSectionsOf } from './split-page.mjs';

const splitOf = (html, body, options) =>
  splitSectionsOf({ html, css: '', source: `export class Page {\n${body}\n}\n` }, { movesMembers: true, ...options });
const sourceOf = ({ elements }, id) => elements.find((element) => element.id === id).source ?? '';

test('a member that one section alone uses goes into its class with what it needs and its comment', () => {
  const split = splitOf(
    `<p data-section="a">{{ total() }}<b (click)="add(2)"></b>{{ both }}</p><p data-section="b">{{ both }}</p>`,
    `  both = 1;
  // What is chosen.
  count = signal(0); // starts empty
  total = computed(() => this.count() * 2);
  add(step: number) { this.count.update((value) => value + step); }`,
  );
  const a = sourceOf(split, 'a');
  assert.match(a, /\/\/ What is chosen\.\n {2}count = signal\(0\); \/\/ starts empty\n {2}total = computed/u);
  assert.match(a, /add\(step: number\)/u);
  assert.doesNotMatch(a, /(?:count|total|add)In/u);
  assert.match(a, /bothIn/u);
  assert.equal(split.source, 'export class Page {\n  both = 1;\n}\n');
  assert.doesNotMatch(split.html, /(?:count|total|add)In/u);
});

test('a member stays on the page when anything but one section could notice the move', () => {
  const two = `<p data-section="a">{{ n() }}</p><p data-section="b"></p>`;
  for (const [html, body] of [
    [`${two}{{ n() }}`, 'n = signal(0);'],
    [two, 'n = signal(0);\n  constructor() { effect(() => localStorage.setItem("n", String(this.n()))); }'],
    [two, 'n = signal(0);\n  private log = effect(() => console.log(this.n()));'],
    [two, 'n = signal(start);'],
    [two, 'n = toSignal(this.stream);\n  stream = null;'],
    [two, 'n = signal(0);\n  self = this;'],
    [`@if (open) {${two}}`, 'open = true;\n  n = signal(0);'],
  ])
    assert.equal(splitOf(html, body).source, undefined, body);
});

test('what a section inside another one uses goes to the outer one when both use it, and is passed down from there', () => {
  const split = splitOf(
    `<div data-section="out">{{ n() }}<p data-section="in">{{ n() }}{{ own }}</p></div>`,
    '  n = signal(0);\n  own = 3;',
  );
  assert.match(sourceOf(split, 'out'), /^ {2}n = signal\(0\);$/mu);
  assert.match(split.elements.find(({ id }) => id === 'out').html, /\[n\]="n\(\)"/u);
  assert.match(sourceOf(split, 'in'), /nIn = input\.required[\s\S]*|own = 3/u);
  assert.match(sourceOf(split, 'in'), /^ {2}own = 3;$/mu);
  assert.doesNotMatch(split.html, /In\]/u);
});
