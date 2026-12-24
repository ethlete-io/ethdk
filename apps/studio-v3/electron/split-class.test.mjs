import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitFilesOf, splitSectionsOf } from './split-page.mjs';

const pageOf = (body) => `export class Page {\n${body}\n}`;
const splitOf = (html, body) => splitSectionsOf({ html, css: '', source: body === null ? null : pageOf(body) });
const shelfOf = (content, body) => splitOf(`<main data-section="shelf">${content}</main>`, body);
const linesOf = ({ source }) =>
  source
    .split('\n')
    .slice(1, -2)
    .map((line) => line.trim());

test('a section takes a signal, a computed and a field of the page under their own names, also through the section around it', () => {
  const { html, elements, uncut } = splitOf(
    '<main data-section="shop"><ul data-section="shelf"><li (click)="count.set(1)">{{ count() }} {{ total() }} {{ unit }}</li></ul></main>',
    "count = signal(0); total = computed(() => this.count() * 2); unit = 'kg';",
  );
  assert.deepEqual(uncut, []);
  assert.deepEqual(
    elements.map(({ crossing }) => crossing),
    [[], []],
  );
  assert.match(
    html,
    /<main studio-element-shop \[countIn\]="count" \[totalIn\]="total" \[unitIn\]="unit" data-section/u,
  );
  assert.match(elements[0].html, /<ul studio-element-shelf \[countIn\]="count" \[totalIn\]="total" \[unitIn\]="unit"/u);
  assert.equal(elements[1].html, '<li (click)="count.set(1)">{{ count() }} {{ total() }} {{ unit }}</li>');
  assert.deepEqual(linesOf(elements[1]), [
    'countIn = input.required<WritableSignal<number>>();',
    'get count() { return this.countIn(); }',
    'totalIn = input.required<Signal<number>>();',
    'get total() { return this.totalIn(); }',
    'unitIn = input.required<string>();',
    'get unit() { return this.unitIn(); }',
  ]);
});

test('a method is passed as a function with its parameters by position, none named like the method', () => {
  const { html, uncut } = shelfOf(
    '<b (click)="put(1, 2); clear(); a(3)"></b>',
    'put(id: number, { length }: string = "") {} clear() {} a(this: Page, x: number) {}',
  );
  assert.deepEqual(uncut, []);
  assert.match(html, /\[putIn\]="\(a, b\) => put\(a, b\)" \[clearIn\]="\(\) => clear\(\)" \[aIn\]="\(b\) => a\(b\)"/u);
});

test('a field a template writes is handed back to the page, through every section around the writer', () => {
  const { html, elements } = splitOf(
    `<main data-section="shop"><p data-section="shelf"><input [(value)]="word" (focus)="isOpen = true" (blur)="hits += 1" /></p></main><p data-section="foot">{{ word }}</p>`,
    "word = ''; isOpen?: boolean; hits = 0;",
  );
  assert.match(html, /shop \[\(wordIn\)\]="word" \[\(isOpenIn\)\]="isOpen" \[\(hitsIn\)\]="hits"/u);
  assert.match(html, /foot \[wordIn\]="word"/u);
  assert.match(elements[0].html, /shelf \[\(wordIn\)\]="word"/u);
  assert.deepEqual(linesOf(elements[1]).slice(0, 3), [
    'wordIn = model.required<string>();',
    'get word() { return this.wordIn(); }',
    'set word(value) { this.wordIn.set(value); }',
  ]);
});

test('a two-way binding to a signal passes the signal itself', () => {
  assert.match(shelfOf('<input [(value)]="word" />', "word = signal('')").html, /shelf \[wordIn\]="word"/u);
});

test('a section stays as markup, with the reason, when the page would work differently', () => {
  const cases = [
    ['{{ gone }}', '', /does not declare gone/u],
    ['{{ sum(1) }}', 'sum(...all: number[]) {}', /any number of arguments/u],
    ['{{ sum(1) }}', 'sum() { return arguments.length; }', /any number of arguments/u],
    ['{{ sum() }}', 'sum = function () {};', /its own this/u],
    ['{{ sum(this) }}', 'sum(page: Page) {}', /hands on this/u],
    [
      '<i (click)="pick(); pick2(chosen)"></i>',
      'chosen = 1; pick() { this.chosen++; } pick2(x: any) {}',
      /listener reads chosen/u,
    ],
    ['<i (click)="hits += 1"></i>', 'hits = 1; pick() { [this.hits] = [2]; }', /listener reads hits/u],
    [
      '<i (click)="fill(); show(hits)"></i>',
      'hits = 1; show(x: any) {} fill() { Object.assign(this, {}); }',
      /listener reads hits/u,
    ],
    ['<input [(value)]="word" />', 'word = make();', /no plain field/u],
    ['<i (click)="size = 9"></i>', 'get size() { return 1; } set size(x) {}', /no plain field/u],
    ['{{ unit }}{{ unitIn }}', 'unit = 1; unitIn = 2;', /unitIn is already a name/u],
    ['{{ unit }}@if (true) {@let unit = 2; {{ unit }}}', 'unit = 1;', /also a name of the template/u],
    ['<b #field></b>', "box = viewChild('field');", /looks for field/u],
    ['<b #field></b>', "@ViewChild('field') box: any;", /looks for field/u],
    ['<b></b>', 'box = viewChild.required(Button);', /looks for a component/u],
  ];
  for (const [content, body, reason] of cases) {
    const { uncut, reasons, elements } = shelfOf(content, body);
    assert.deepEqual([uncut, elements.length], [['shelf'], 0], content);
    assert.match(reasons[0], reason);
  }
});

test('only the sections that cannot take a name stay as markup, and a page without a class still is cut', () => {
  const body = 'chosen = 1; pick() { this.chosen++; } say(x: any) {}';
  const { uncut, elements } = splitOf(
    '<p data-section="show">{{ chosen }}</p><p data-section="act"><i (click)="say(chosen)"></i></p>',
    body,
  );
  assert.deepEqual([uncut, elements.map(({ id }) => id)], [['act'], ['show']]);
  const bare = splitOf('<p data-section="show">a</p><p data-section="act">{{ chosen }}</p>', null);
  assert.deepEqual([bare.uncut, bare.elements.map(({ id }) => id)], [['act'], ['show']]);
});

test('the files of a split page hold the class of a section that takes a member', () => {
  const { files, crossing } = splitFilesOf({
    html: '<p data-section="shelf">{{ unit }}</p>',
    css: '',
    source: `import { x } from './x';\nconst y = class {};\nclass Row {}\n@Component({})\n${pageOf('unit = 1;')}`,
  });
  assert.deepEqual(crossing, []);
  assert.match(files['elements/shelf/shelf.component.ts'], /unitIn = input\.required<number>\(\);/u);
});
