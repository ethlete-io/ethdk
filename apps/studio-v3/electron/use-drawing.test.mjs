import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  parseTemplate,
  TmplAstElement,
  TmplAstForLoopBlock,
  TmplAstIfBlock,
  TmplAstLetDeclaration,
} from '@angular/compiler';
import { ownDrawingOf } from './own-drawing.mjs';
import { standInsOf } from './stand-ins.mjs';

const drawnOf = (levels) => {
  const standIns = standInsOf({ sources: [], markup: '', dataLists: () => [], others: [], fields: [] });
  const parsed = levels.map((markup) => ({
    markup,
    nodes: parseTemplate(markup, '').nodes,
    offset: markup.indexOf('<use-'),
  }));

  return ownDrawingOf(parsed, {
    placeOf: (depth) => `studio-level-${depth + 1}`,
    css: '',
    placeCss: '',
    placeSource: '',
    standIns,
  }).templates;
};

const placedIn = (html, { values, attribute = 'data-drawing' }) => {
  const placed = [];
  const read = ({ ast }, scope) =>
    runInNewContext(html.slice(ast.sourceSpan.start, ast.sourceSpan.end), { ...scope, $any: (value) => value });
  const walk = (nodes, outer) => {
    const scope = { ...outer };
    for (const node of nodes) {
      if (node instanceof TmplAstLetDeclaration) scope[node.name] = read({ ast: node.value.ast }, scope);
      if (node instanceof TmplAstForLoopBlock)
        for (const row of read(node.expression, scope)) walk(node.children, { ...scope, [node.item.name]: row });
      if (node instanceof TmplAstIfBlock)
        walk(node.branches.find(({ expression }) => !expression || read(expression, scope)).children, scope);
      if (!(node instanceof TmplAstElement)) continue;
      if (node.attributes.some(({ name }) => name === attribute)) {
        const valueOf = (name) => {
          const input = node.inputs.find((one) => one.name === name);

          return input && read(input.value, scope);
        };
        placed.push([(valueOf('data-drawing-unmet') ?? null) !== null, valueOf('text')]);
      }
      walk(node.children, scope);
    }
  };
  walk(parseTemplate(html, '', { preserveWhitespaces: true }).nodes, values);

  return placed;
};

const LOOPS = {
  'a shop, a condition that gives a name': {
    html: '@for (one of all; track $index) { @if (one.more; as more) { <use-a [text]="one.name + more.price" /> } }',
    values: {
      all: [
        { name: 'a', more: null },
        { name: 'b', more: { price: 4 } },
      ],
    },
    first: 'b4',
  },
  'a club, a condition within another, which reads what the first one asks for': {
    html: '@for (one of all; track $index) { @if (one.at) { <p>@if (isLate(one.at)) { <use-a [text]="one.name" /> }</p> } }',
    values: {
      all: [{ name: 'a' }, { name: 'b', at: { hour: 9 } }, { name: 'c', at: { hour: 20 } }],
      isLate: (at) => at.hour > 18,
    },
    first: 'c',
  },
  'a workshop, the branch after two others': {
    html: '@for (one of all; track $index) { @if (one.isDone) { <i></i> } @else if (one.isLate) { <b></b> } @else { <use-a [text]="one.name" /> } }',
    values: { all: [{ name: 'a', isDone: true }, { name: 'b', isLate: true }, { name: 'c' }] },
    first: 'c',
  },
  'a tool, a loop in a loop whose first list has no row': {
    html: '@for (one of all; track $index) { @for (part of one.parts; track $index) { <use-a [text]="part.name" /> } }',
    values: { all: [{ parts: [] }, { parts: [{ name: 'b' }] }] },
    first: 'b',
  },
  'a tool, what stands where a list has no row': {
    html: '@for (one of all; track $index) { @for (part of one.parts; track $index) { <i></i> } @empty { <use-a [text]="one.name" /> } }',
    values: {
      all: [
        { name: 'a', parts: [1] },
        { name: 'b', parts: [] },
      ],
    },
    first: 'b',
  },
  'a station, one case': {
    html: '@for (one of all; track $index) { @switch (one.kind) { @case (1) { <i></i> } @case (2) { <use-a [text]="one.name" /> } @default { <b></b> } } }',
    values: {
      all: [
        { name: 'a', kind: 1 },
        { name: 'b', kind: 3 },
        { name: 'c', kind: 2 },
      ],
    },
    first: 'c',
  },
  'a station, no case': {
    html: '@for (one of all; track $index) { @switch (one.kind) { @case (1) { <i></i> } @default { <use-a [text]="one.name" /> } } }',
    values: {
      all: [
        { name: 'a', kind: 1 },
        { name: 'b', kind: 3 },
      ],
    },
    first: 'b',
  },
  'a museum, a closed area around the loop': {
    html: '@if (isOpen) { @for (one of all; track $index) { <p *ngIf="one.isShown"><use-a [text]="one.name" /></p> } }',
    values: { isOpen: false, all: [{ name: 'a' }, { name: 'b', isShown: true }] },
    first: 'b',
  },
};

for (const [name, { html, values, first }] of Object.entries(LOOPS))
  test(`${name}: the uses in rows the page leaves out are marked`, () => {
    const [drawn] = drawnOf([html]);
    const placed = placedIn(drawn, { values });
    assert.equal(placed.find(([isMarked]) => !isMarked)?.[1], first, drawn);
    assert.equal(placed.filter(([isMarked]) => !isMarked).length, 1);
  });

test('the row of an outer template is marked, and so is a condition of the inner one', () => {
  const [outer, inner] = drawnOf([
    '@for (one of all; track $index) { @if (one.isOn) { <use-b [one]="one" /> } }',
    '@if (one().at) { <use-a [text]="one().at" /> }',
  ]);
  const all = [{}, { isOn: true }];
  const outerMarks = placedIn(outer, { values: { all }, attribute: 'studio-level-1' }).map(([isMarked]) => isMarked);
  assert.deepEqual(outerMarks, [true, false]);
  const marksOf = (one) => placedIn(inner, { values: { one: () => one } }).map(([isMarked]) => isMarked);
  assert.deepEqual([marksOf({}), marksOf({ at: 'x' })], [[true], [false]]);
});

test('a condition no loop holds leaves no mark', () => {
  const [drawn] = drawnOf(['@if (isOpen) { <use-a text="x" /> }']);
  assert.doesNotMatch(drawn, /unmet/iu);
});

const BESIDE = {
  'a shop, a filter that others read, before the shelf': {
    html: '<div class="laden"><section studio-element-filter #filter class="filter"></section><section studio-element-regal class="regal"><use-a /></section></div>',
    beside: ['section.filter'],
    after: [],
  },
  'a club, a table of days with loops, a component and pictures': {
    html: '@let rest = names; <div><b>Tor {{ rest.length }}</b><et-badge class="x" [text]="names" />@if (names.length) { <i #ref (click)="go()">x</i> } @else { <u></u> }<use-a />@for (one of names; track one) { <td colspan="2" [class.on]="one">{{ one }}</td> }<p *ngIf="names"><img src="a.png"></p><img src="b.png" width="20"><svg class="s"><path d="M0"/></svg></div>',
    beside: ['b', 'div.x', 'i', 'u'],
    after: ['td', 'p', 'img', ':svg:svg.s'],
  },
};

for (const [name, { html, beside, after }] of Object.entries(BESIDE))
  test(`${name}: every element beside the use holds its place, and nothing in it mounts or loads`, () => {
    const [drawn] = drawnOf([html]);
    const shells = [];
    const walk = (nodes) => {
      for (const node of nodes) {
        const attributes = Object.fromEntries((node.attributes ?? []).map((one) => [one.name, one.value]));
        if ('data-drawing-shell' in attributes) {
          assert.ok('inert' in attributes, drawn);
          assert.deepEqual([node.outputs, node.references], [[], []]);
          const at = node.sourceSpan.start.offset < drawn.indexOf('<use-a') ? 'beside' : 'after';
          shells.push([at, [node.name, attributes.class].filter(Boolean).join('.')]);
        }
        for (const branch of node.branches ?? []) walk(branch.children);
        walk(node.children ?? []);
      }
    };
    const { nodes, errors } = parseTemplate(drawn, '', { preserveWhitespaces: true });
    assert.equal(errors, null);
    walk(nodes);
    const at = (side) => shells.filter(([one]) => one === side).map(([, shell]) => shell);
    assert.deepEqual([at('beside'), at('after')], [beside, after], drawn);
    assert.doesNotMatch(drawn, /src=|studio-element-filter|#filter|#ref|<path|<et-badge/u);
  });

test('beside the use nothing reads an element that is not mounted, or a name declared elsewhere', () => {
  const [drawn] = drawnOf([
    '@let far = field.value;<input #field>@if (field.value) { <a></a> }@for (one of far; track one) { <b></b> }@if (isOn) { @let near = 1;<i [class.x]="near"></i> }<p [class.y]="late"></p><use-a />@let late = 2;',
  ]);
  assert.doesNotMatch(drawn, /field|far|near|late/u);
  assert.match(drawn, /<input data-drawing-shell[\s\S]*<i data-drawing-shell[\s\S]*<p data-drawing-shell/u);
});

test('a sibling of the use still reads the name of an element around it, never that of an empty one', () => {
  const [drawn] = drawnOf([
    '<main #around><input #field><p [class.x]="around.title"></p><p [class.y]="field.value"></p><use-a /></main>',
  ]);
  assert.match(drawn, /<main [^>]*#around[\s>]/u);
  assert.match(drawn, /<p data-drawing-shell[^>]*\[class\.x\]="around\?\.title"/u);
  assert.doesNotMatch(drawn, /field/u);
});
