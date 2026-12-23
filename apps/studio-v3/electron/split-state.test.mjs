import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitOf } from './split-start-page.mjs';
import { hasPlainState, signalStateOf } from './split-state.mjs';

const sourceOf = (body) => `export class Page {\n  ${body}\n}\n`;
const pageOf = (html, body) => ({ html, css: '', source: sourceOf(body) });
const bodyOf = ({ source }) => source.slice('export class Page {\n  '.length, -'\n}\n'.length);
const turned = (html, body) => {
  const page = pageOf(html, body);
  const next = signalStateOf(page);

  return next === page ? null : [next.html, bodyOf(next)];
};

test('a section reads a method over a field another section writes: the field is a signal, so the method follows it', () => {
  const { files } = splitOf(
    pageOf(
      '<p data-section="shelf"><button (click)="add()">+</button></p><p data-section="cart">{{ total() }}</p>',
      'count = 0; add() { this.count += 1; } total() { return this.count * 2; }',
    ),
  );
  assert.match(
    files['pages/start/page.component.ts'],
    /count = signal\(0\); add\(\) \{ this\.count\.set\(this\.count\(\) \+ \(1\)\); \} total\(\) \{ return this\.count\(\) \* 2; \}/u,
  );
  assert.match(files['pages/start/page.html'], /\[totalIn\]="\(\) => total\(\)"/u);
});

test('every written field becomes a signal, in the class and in the template', () => {
  assert.deepEqual(
    turned(
      '<i (click)="open = !open; hits += 1 " [(value)]="word" [o]="{ open }">{{ this.open }} {{ unit }}@let hits2 = hits;@for (open of rows; track open) {{{ open }}}</i>',
      "open?: boolean; hits = 0; word: string | null = null; unit = 'kg'; rows: number[] = []; pick() { this.rows = [...this.rows, 1]; this.hits++; }",
    ),
    [
      '<i (click)="open.set(!open()); hits.set(hits() + (1)) " [(value)]="word" [o]="{ open: open() }">{{ this.open() }} {{ unit }}@let hits2 = hits();@for (open of rows(); track open) {{{ open }}}</i>',
      "open = signal<boolean | undefined>(undefined); hits = signal(0); word = signal<string | null>(null); unit = 'kg'; rows = signal<number[]>([]); pick() { this.rows.set([...this.rows(), 1]); this.hits.update((value) => value + 1); }",
    ],
  );
});

test('a page with one case no signal can carry stays as it is written, and its Bausteine are checked with it', () => {
  const cases = [
    ['{{ rows }}', 'rows: number[] = []; add() { this.rows.push(1); }'],
    ['{{ rows }}', 'rows = [{ done: false }]; add() { const row = this.rows.find(Boolean); row.done = true; }'],
    ['{{ rows }}', 'rows = [{ done: false }]; add() { const all = [...this.rows]; all[0].done = true; }'],
    ['@for (row of rows; track $index) {<i (click)="row.done = true"></i>}', 'rows = [{ done: false }];'],
    ['<i (click)="rows.push(1)"></i>', 'rows: number[] = [];'],
    ['{{ a }}', 'a = 0; b = 0; add() { const c = (this.a = this.b++); }'],
    ['{{ a }}', 'a = 0; add() { [this.a] = [1]; }'],
    ['{{ a }}', 'a = 0; add() { Object.assign(this, { a: 1 }); }'],
    ['{{ next() }}', 'a = 0; next() { this.a += 1; return this.a; }'],
    ['{{ a() }}', 'a = make(); add() { this.a = make(); }'],
  ];
  for (const [html, body] of cases) {
    const page = pageOf(html, body);
    assert.equal(signalStateOf(page), page, body);
    assert.equal(hasPlainState([page]), true, body);
  }
});

test('a page whose state is in signals needs no check with the page, whatever it does with its own copies', () => {
  const cases = [
    ['<i (click)="open.set(!open())">{{ open() }}</i>', 'open = signal(false);'],
    [
      '{{ sums() }}',
      'rows = signal([1]); sums() { const all = []; for (const row of this.rows()) all.push(row); return all.sort(); }',
    ],
    [
      '{{ sums() }}',
      'rows = [1]; sums() { return this.rows.reduce((all, row) => { all[row] = 1; return all; }, {}); }',
    ],
    [
      '<i (click)="$any($event.target).value = 1; $any($event.target).classList.add(1)"></i><b #box></b><i (click)="box.title = 2"></i>',
      '',
    ],
    [
      '',
      'valueIn = model<any>(); get value() { return this.valueIn(); } set value(value) { this.valueIn.set(value); }',
    ],
  ];
  for (const [html, body] of cases) assert.equal(hasPlainState([pageOf(html, body)]), false, body || html);
});

test('a ref whose property another section shows is state no signal holds; its own section needs nothing', () => {
  const stateOf = (html) => {
    const { files } = splitOf(pageOf(html, ''));
    const paths = Object.keys(files).filter((path) => path.endsWith('.html'));

    return hasPlainState(
      paths.map((path) => ({ html: files[path], source: files[path.replace(/html$/u, 'component.ts')] })),
    );
  };
  const field = '<p data-section="form"><input #field (input)="0" />OWN</p>';
  assert.equal(stateOf(`${field}<p data-section="result">{{ field.value }}</p>`), true);
  assert.equal(stateOf(`${field.replace('OWN', '{{ field.value }}')}<p data-section="result">x</p>`), false);
  assert.equal(stateOf(`${field}<p data-section="result"><i (click)="field.focus()"></i></p>`), false);
});

test('a write to what a component sends is a write to the state of the page', () => {
  const stateOf = (attribute, handler) => hasPlainState([pageOf(`<li ${attribute} (chosen)="${handler}"></li>`, '')]);
  assert.equal(stateOf('studio-component-order', '$event.by = 1'), true);
  assert.equal(stateOf('studio-component-order', '$event.steps.push(1)'), true);
  assert.equal(stateOf('studio-component-order', '$event.stopPropagation()'), false);
  assert.equal(stateOf('class="order"', '$event.by = 1'), false);
});
