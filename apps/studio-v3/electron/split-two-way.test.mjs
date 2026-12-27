import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { declaredIn } from './baustein-inputs.mjs';
import { slotsOfClass, splitComponentsOf } from './split-components.mjs';
import { splitSectionOf } from './split-section.mjs';

const sourceOf = (members) => `export class Seite {\n${members.map((one) => `  ${one};\n`).join('')}}\n`;
const cutOf = (html, members) => splitComponentsOf({ html, css: '', source: sourceOf(members) }, { isFinal: true });
const search = (name) =>
  `<div data-component="Titelsuche" class="flex"><b>Suche</b><i>nach Titel</i><input et-input [(value)]="${name}"></div>`;

test('kino: a marked component with a two-way SDK input is cut, through the element of its section', () => {
  const split = cutOf(
    `<main data-section="kopf"><h1>Filme</h1>${search('wort')}</main><p data-section="liste">{{ wort() }}</p>`,
    ["wort = signal('')"],
  );
  const [one] = split.components;
  assert.deepEqual(split.refused, []);
  assert.match(one.html, /\[\(value\)\]="wort"/u);
  assert.match(one.source, /wort = model<any>\(\)/u);
  const kopf = split.elements.find(({ id }) => id === 'kopf');
  assert.match(kopf.html, /studio-component-titelsuche \[\(wort\)\]="wort"/u);
  assert.match(kopf.source, /wort = model\.required<.+>\(\)/u);
  assert.match(split.html, /\[\(wort\)\]="wort"/u);
});

test('werkstatt: several bindings on unlike tags in two places keep their own state', () => {
  const card = (a, b) =>
    `<article data-component="Auftrag" class="p-4"><h3>Hobel</h3><app-menge [(menge)]="${a}"></app-menge><input [(value)]="${b}"><p>{{ ${b}() }}</p></article>`;
  const split = cutOf(`<main data-section="a">${card('eins', 'text')}${card('zwei', 'notiz')}</main>`, [
    'eins = signal(1)',
    'zwei = signal(2)',
    "text = signal('')",
    "notiz = signal('')",
  ]);
  const [one] = split.components;
  assert.deepEqual(split.refused, []);
  assert.equal(one.uses, 2);
  assert.match(one.html, /\[\(menge\)\]="eins"/u);
  assert.match(split.elements[0].html, /\[\(eins\)\]="zwei" \[\(\w+\)\]="notiz"/u);
});

test('a two-way binding to a value of its own loop stays inside', () => {
  const split = cutOf(
    `<main data-section="a"><ul data-component="Liste"><li>x</li><li>y</li>@for (row of rows(); track row.id) {<li><input [(value)]="row.text"></li>}</ul></main>`,
    ["rows = signal([{ id: 1, text: 'a' }])"],
  );
  assert.deepEqual(split.refused, []);
  assert.match(split.components[0].html, /\[\(value\)\]="row\.text"/u);
});

test('places with another number of bound rows refuse with the reason', () => {
  const card = (names) =>
    `<div data-component="Wahl" class="p-4"><h3>Wahl</h3><ul>${names.map((n) => `<li class="z"><b>${n}</b><input [(value)]="${n}"></li>`).join('')}</ul></div>`;
  const split = cutOf(
    `<main data-section="s">${card(['anna', 'bert'])}${card(['cem', 'dora', 'emil'])}</main>`,
    ['anna', 'bert', 'cem', 'dora', 'emil'].map((n) => `${n} = signal('')`),
  );
  assert.ok(split.refused.some(({ mark, reason }) => mark === 'Wahl' && /two-way binding in a row/u.test(reason)));
});

test('a section takes the known component again', () => {
  const [first] = cutOf(`<main data-section="kopf">${search('wort')}</main>`, ["wort = signal('')"]).components;
  const slots = slotsOfClass(declaredIn(first.source), first.slots);
  assert.equal(slots[0].type, 'model');
  const again = splitSectionOf(
    { id: 'kopf', tag: 'main', html: search('frage'), css: '', source: sourceOf(["frage = signal('')"]) },
    { known: [{ ...first, slots }], isFinal: true },
  );
  assert.match(again.html, /studio-component-titelsuche \[\(wort\)\]="frage"/u);
});

test('a section tells what it refused', () => {
  const html = '<p data-component="Karte"><b>a</b><i>b</i><u>c</u>@let n = 1; {{ n }}</p>';
  const { refused } = splitSectionOf(
    { id: 'kopf', tag: 'main', html, css: '', source: sourceOf([]) },
    { isFinal: true },
  );
  assert.equal(refused[0].mark, 'Karte');
});
