import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitSectionsOf } from './split-page.mjs';
import { hasPlainState } from './split-state.mjs';

const splitOf = (html, body) => splitSectionsOf({ html, css: '', source: `export class Page {\n${body}\n}\n` });
const memberOf = ({ elements }, id) =>
  elements
    .find((element) => element.id === id)
    .source.split('\n')
    .slice(1, -2)
    .map((line) => line.trim());

const WORD = `word = signal('');`;
const STAYS = 'wordIn = input.required<WritableSignal<string>>();';

test('a value a section only reads is a typed input, one it sets is a model bound two-way', () => {
  const split = splitOf(
    `<p data-section="a"><input [(value)]="word" />{{ size() }}</p><p data-section="b">{{ word() }}</p><p data-section="c"><b (click)="word.set('x')"></b></p>`,
    `${WORD}\nsize = computed(() => this.word().length);`,
  );
  assert.deepEqual(memberOf(split, 'a'), ['word = model.required<string>();', 'size = input.required<number>();']);
  assert.deepEqual(memberOf(split, 'b'), ['word = input.required<string>();']);
  assert.deepEqual(memberOf(split, 'c'), ['word = model.required<string>();']);
  assert.match(split.html, /studio-element-a \[\(word\)\]="word" \[size\]="size\(\)"/u);
  assert.match(split.html, /studio-element-b \[word\]="word\(\)"/u);
  assert.equal(hasPlainState([split, ...split.elements]), false);
});

test('a section around another one hands the model on', () => {
  const split = splitOf(
    `<div data-section="a">{{ word() }}<p data-section="b"><b (click)="word.set('x')"></b></p></div>`,
    WORD,
  );
  assert.deepEqual(memberOf(split, 'a'), ['word = model.required<string>();']);
  assert.match(split.elements.find(({ id }) => id === 'a').html, /\[\(word\)\]="word"/u);
});

test('a value both sides touch in one step stays the signal itself', () => {
  const other = '<p data-section="b">{{ word() }}</p>';
  const clear = `${WORD}\nclear() { this.word.set(''); }`;
  for (const [html, body] of [
    [`<p data-section="a"><b (click)="word.set('x'); clear()"></b></p>${other}`, clear],
    [`<p data-section="a"><b (click)="clear(); word.set(word() + 1)"></b></p>${other}`, clear],
    [`<div (click)="clear()"><p data-section="a"><b (click)="word.set('x')"></b></p></div>${other}`, clear],
    [`<i (document:click)="clear()"></i><p data-section="a"><b (click)="word.set('x')"></b></p>${other}`, clear],
    [`<i (blur)="word.set('')"></i><p data-section="a"><b (click)="word.set('x')"></b></p>${other}`, WORD],
    [
      `<p data-section="a"><b (click)="word.set('x')"></b></p>${other}`,
      `${WORD}\nconstructor() { effect(() => this.word.set('')); }`,
    ],
  ])
    assert.ok(memberOf(splitOf(html, body), 'a').includes(STAYS), html);

  const apart = `<i (click)="clear()"></i><p data-section="a"><b (click)="word.set('x')"></b></p>${other}`;
  assert.deepEqual(memberOf(splitOf(apart, clear), 'a'), ['word = model.required<string>();']);
});

test('a signal stays itself where its value is not enough', () => {
  const other = '<p data-section="b">{{ word() }}</p>';
  for (const [html, body] of [
    [`<p data-section="a">{{ show(word) }}</p>${other}`, `${WORD}\nshow(one: Signal<string>) { return one(); }`],
    [`<p data-section="a" word="1">{{ word() }}</p>${other}`, WORD],
  ])
    assert.ok(memberOf(splitOf(html, body), 'a').includes(STAYS), html);

  const button = splitOf(
    `<p data-section="a" etButton>{{ loading() }}{{ word() }}</p><p data-section="b">{{ loading() }}{{ word() }}</p>`,
    `${WORD}\nloading = signal('');`,
  );
  assert.ok(memberOf(button, 'a').includes('loadingIn = input.required<WritableSignal<string>>();'));
  assert.ok(memberOf(button, 'a').includes('word = input.required<string>();'));

  const derived = splitOf(
    `<p data-section="a"><b (click)="word.set('x'); show(size())"></b></p>`,
    `${WORD}\nsize = computed(() => this.word().length);\nshow(size: number) { return size; }`,
  );
  assert.ok(memberOf(derived, 'a').includes('sizeIn = input.required<Signal<number>>();'));
});
