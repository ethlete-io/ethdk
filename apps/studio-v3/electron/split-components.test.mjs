import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filledTemplateOf } from './baustein-inputs.mjs';
import { joinedCssOf, splitComponentFilesOf, splitComponentsOf } from './split-components.mjs';
import { expandStudioMedia } from './studio-media-markup.mjs';

const pageOf = (body) => `<section data-section="list" data-name="List">${body}</section>`;
const cell = (title, extra = '') => `<li class="cell"><h3>${title}</h3><p>Text ${title}</p>${extra}</li>`;
const summaryOf = ({ components }) => components.map(({ id, uses, inputs }) => [id, uses, inputs]);

test('places built alike become one component, their differences inputs, a missing piece an @if', () => {
  const html = pageOf(`<ul class="row">${cell('One', '<b class="mark">New</b>')}${cell('Two')}</ul>`);
  const split = splitComponentsOf({ html, css: '.row { gap: 4px; } .cell { color: red; } .cell h3 { margin: 0; }' });
  assert.deepEqual(summaryOf(split), [['cell', 2, ['titel', 'text', 'mitmark']]]);
  const [{ html: markup, css }] = split.components;
  assert.equal(markup, '<h3>{{ titel() }}</h3><p>{{ text() }}</p>@if (mitmark()) {<b class="mark">New</b>}');
  assert.match(css, /:host\(\.cell\) h3 \{ margin: 0 \}/u);
  assert.match(
    split.elements[0].html,
    /<li studio-component-cell titel="Two" text="Text Two" \[mitmark\]="false" class="cell"><\/li>/u,
  );
  assert.doesNotMatch(split.elements[0].css, /h3/u);
});

test('rows of a component inside another one are passed as a list', () => {
  const box = (title, cells) =>
    `<div class="box"><h2>${title}</h2><ul class="row">${cells.map((one) => cell(one)).join('')}</ul></div>`;
  const split = splitComponentsOf({
    html: pageOf(box('A', ['One', 'Two']) + box('B', ['Three', 'Four', "Five's"])),
    css: '',
  });
  assert.deepEqual(summaryOf(split), [
    ['cell', 5, ['titel', 'text']],
    ['box', 2, ['titel', 'eintraege']],
  ]);
  assert.match(
    split.components[1].html,
    /@for \(eintrag of eintraege\(\); track \$index\) \{<li studio-component-cell/u,
  );
});

test('a row of a loop is a component, what it reads from outside an input and its event an output', () => {
  const row = '<li class="cell"><b>{{ price(one.cost) }}</b><i>x</i><button (click)="add(one)">Add</button></li>';
  const split = splitComponentsOf({ html: pageOf(`@for (one of all; track one) {${row}}`), css: '' });
  assert.deepEqual(summaryOf(split), [['cell', 1, ['text', 'beiclick']]]);
  assert.match(split.elements[0].html, /\[text\]="price\(one\.cost\)" \(beiclick\)="add\(one\)"/u);
});

test('single buttons and once used pieces stay; wrong agent data changes nothing, a name is taken', () => {
  const html = pageOf(`<button class="go">A</button><button class="go">B</button>${cell('One')}${cell('Two')}`);
  const names = (agent) => splitComponentsOf({ html, css: '' }, { agent }).components.map(({ name }) => name);
  assert.deepEqual(names({}), ['Cell']);
  assert.deepEqual(names({ names: { nothing: 'X', 'li.cell': 4 }, same: [['li.cell', 'li.gone'], 3] }), ['Cell']);
  assert.deepEqual(names({ names: { 'li.cell': 'Karte' } }), ['Karte']);
});

test('stylesheets of several places keep the order of each', () => {
  assert.equal(
    joinedCssOf(['a { x: 1 } c { x: 3 }', 'a { x: 1 } b { x: 2 } c { x: 3 }']),
    'a { x: 1 }\nb { x: 2 }\nc { x: 3 }',
  );
});

test('an input never has the name of an HTML attribute: its host would take the value as its own', () => {
  const bar = (width, word) =>
    `<li class="cell"><b class="cell-title">${word}</b><i title="${word}!"><span style="width: ${width}%"></span></i><u class="cell-label">${word}?</u></li>`;
  const split = splitComponentsOf({ html: pageOf(bar(60, 'One') + bar(35, 'Two')), css: '' });
  assert.deepEqual(summaryOf(split), [['cell', 2, ['titel', 'hinweis', 'stil', 'beschriftung']]]);
  assert.match(split.components[0].html, /<span \[attr\.style\]="stil\(\)">/u);
  assert.doesNotMatch(split.elements[0].html, / (?:style|title|label)=/u);
});

test('rows of two kinds are never merged into one', () => {
  const link = (word) => `<a class="link" href="#${word}">${word}<img src="assets/${word}.png"><i>x</i></a>`;
  const box = (title, rows) =>
    `<div class="box"><h2>${title}</h2><p>${title} text</p><em>new</em><i>a</i><u>b</u><b>c</b><s>d</s>${rows}</div>`;
  const plain = (word) => `<button class="go">${word}</button>`;
  const split = splitComponentsOf({
    html: pageOf(
      box('A', link('one') + link('two')) +
        box('B', plain('three') + plain('four') + plain('five')) +
        box('C', link('six')),
    ),
    css: '',
  });
  const own = split.components.find(({ id }) => id === 'box');
  assert.match(own.html, /<a studio-component-link/u);
  assert.match(own.html, /<button class="go">/u);
});

test('a self-closing tag inside a component is closed again', () => {
  const icon = '<svg viewBox="0 0 4 4"><circle r="2" /><path d="M0 0" /></svg>';
  const split = splitComponentsOf({ html: pageOf(`${cell('One', icon)}${cell('Two', icon)}`), css: '' });
  assert.match(
    split.components[0].html,
    /<svg viewBox="0 0 4 4"><circle r="2"><\/circle><path d="M0 0"><\/path><\/svg>$/u,
  );
});

test('an image, its label and an icon that differ are inputs, a place in a repeat stays as it is', () => {
  const media = (source, label) =>
    `<studio-media kind="image" ${source} purpose="Cover" aspect="2:3" label="${label}"></studio-media>`;
  const tile = (source, icon) =>
    `<li class="tile">${media(source, `Bild ${icon}`)}<b>${icon}</b><studio-icon name="${icon}"></studio-icon></li>`;
  const split = splitComponentsOf({
    html: pageOf(
      `${tile('asset="one"', 'play')}${tile('asset="two"', 'star')}<studio-repeat set="films">${tile('field="cover"', 'star')}</studio-repeat>`,
    ),
    css: '',
  });
  assert.deepEqual(split.refused, [{ key: 'li.tile', reason: 'a place inside a studio element' }]);
  assert.deepEqual(summaryOf(split), [['tile', 2, ['bild', 'alternativtext', 'text', 'symbol']]]);
  const [{ html }] = split.components;
  assert.match(
    html,
    /<studio-media kind="image" \[asset\]="bild\(\)" purpose="Cover" aspect="2:3" \[label\]="alternativtext\(\)">/u,
  );
  assert.match(html, /<studio-icon \[name\]="\w+\(\)">/u);
  assert.match(split.elements[0].html, /studio-component-tile bild="two"/u);
  const { html: expanded, media: found } = expandStudioMedia(html, 'tile.html');
  assert.equal(found, true);
  assert.match(expanded, /@if \(\(bild\(\)\) \| studioMedia/u);
  assert.match(expanded, /\[alt\]="\(alternativtext\(\)\) \?\? ''"/u);
});

test('a void tag written with a slash gets no end tag inside a component', () => {
  const split = splitComponentsOf({ html: pageOf(`${cell('One', '<br />')}${cell('Two', '<br />')}`), css: '' });
  assert.match(split.components[0].html, /<br>$/u);
});

test('the class of a connected element is one of the files, and a section that stays markup is named', () => {
  const html =
    '<section data-section="search"><input #field><p>A</p></section>' +
    '<section data-section="go"><button (click)="field.focus()">Go</button></section>' +
    '<section data-section="stays" #own><p>B</p></section>';
  const { files, uncut } = splitComponentFilesOf({ html, css: '' });
  assert.match(files['elements/search/search.component.ts'], /^export class Element \{/u);
  assert.deepEqual(uncut, ['stays']);
});

test('with the class of the page, a section with a component takes the members that the component reads', () => {
  const row = '<li class="cell"><b>{{ price(one) }}</b><i>x</i><button (click)="add(one)">Add</button></li>';
  const html = `<section data-section="list"><ul>@for (one of all; track one) {${row}}</ul></section>`;
  const source = 'export class Seite { all = [1]; price(one) { return one; } add(one) {} }';
  const { files, uncut, reasons, crossing } = splitComponentFilesOf({ html, css: '', source });
  assert.deepEqual([uncut, reasons, crossing], [[], [], []]);
  assert.match(files['elements/list/list.component.ts'], /get price\(\)[^]*get add\(\)/u);
  assert.match(files['pages/start/page.html'], /\[priceIn\]=/u);
});

test('a place that no component can stand in stays as it is, and the reason is named', () => {
  const card = (name) => `<div class="card"><h3>${name}</h3><input ${name}><p>Text</p></div>`;
  const html = pageOf(
    `${card('#one')}${card('#two')}<button (click)="one.focus()">Go</button>`.replaceAll('<h3>#', '<h3>'),
  );
  const split = splitComponentsOf({ html, css: '' });
  assert.deepEqual(split.components, []);
  assert.match(split.refused[0].reason, /^input #/u);
  const same = pageOf(`${cell('One', '<input #field>')}${cell('Two', '<input #field>')}{{ field.value }}`);
  const { components, refused, elements } = splitComponentsOf({ html: same, css: '' });
  assert.deepEqual([components, refused.length], [[], 1]);
  assert.doesNotMatch(elements[0].html, /split-place|studio-component/u);
});

const area = (name, word) =>
  `<div class="${name}"><p>${word}</p><img src="assets/${name}.png"><p>${word} more</p><a href="#">Go</a></div>`;

test('a section of separate areas is split into them, texts, links and buttons stay', () => {
  const html =
    `<section data-section="head"><a href="#">Logo</a><nav class="menu"><a href="#">A</a><a href="#">B</a></nav><button>Me</button></section>` +
    `<section data-section="top"><div class="wrap">${area('stage', 'One')}${area('side', 'Two')}<p>Text</p><a href="#">More</a></div></section>`;
  const { components, elements } = splitComponentsOf({ html, css: '.stage { gap: 1px; } .stage p { margin: 0; }' });
  assert.deepEqual(summaryOf({ components }), [
    ['menu', 1, []],
    ['stage', 1, []],
    ['side', 1, []],
  ]);
  assert.match(
    elements[1].html,
    /<div studio-component-stage class="stage"><\/div>.*<p>Text<\/p><a href="#">More<\/a>/u,
  );
  assert.match(components[1].css, /:host\(\.stage\) p/u);
});

test('blocks under one heading are one topic and stay', () => {
  const html = pageOf(`<div class="head"><h2>All</h2></div>${area('stage', 'One')}${area('side', 'Two')}`);
  assert.deepEqual(splitComponentsOf({ html, css: '' }).components, []);
});

test('no component for one image, one link in tags of its own or a list of components', () => {
  const link = '<li class="tag"><a href="#"><span>A</span><span>3</span></a></li>';
  const picture = '<div class="shot"><i class="shade"></i><img src="assets/a.png"></div>';
  const list = `<ul class="row">${cell('One')}${cell('Two')}</ul>`;
  const split = splitComponentsOf({ html: pageOf(link + link + picture + picture + list + list), css: '' });
  assert.deepEqual(
    split.components.map(({ id }) => id),
    ['cell'],
  );
});

test('no component that is a whole section, its pieces become components', () => {
  const block = (title) => `<div class="block"><h2>${title}</h2>${cell('One')}${cell('Two')}${cell('Three')}</div>`;
  const html = ['a', 'b'].map((id) => `<section data-section="${id}">${block(id)}</section>`).join('');
  const split = splitComponentsOf({ html, css: '' });
  assert.deepEqual(
    split.components.map(({ id, uses }) => [id, uses]),
    [['cell', 6]],
  );
});

test('one class with another small piece is one component, not two', () => {
  const head = (title, extra) => `<div class="head"><h2>${title}</h2>${extra}</div>`;
  const html = pageOf(
    head('A', '<p>Text</p>') +
      head('B', '<p>Text b</p>') +
      head('C', '<a href="#">All<i></i></a>') +
      head('D', '<a href="#">More<i></i></a>'),
  );
  assert.deepEqual(
    splitComponentsOf({ html, css: '' }).components.map(({ id, uses }) => [id, uses]),
    [['head', 4]],
  );
});

test('a place with a state of its own is the same component, a state inside it an input', () => {
  const entry = (word, own = '', inner = '') =>
    `<li${own}><img src="assets/${word}.png" alt=""><b>${word}</b><a href="#"${inner}><i>x</i>Go ${word}</a></li>`;
  const list = (rows) => `<ol class="index">${rows}</ol>`;
  const css = '.index li b { margin: 0; } .index li.on b { color: red; }';
  const on = splitComponentsOf({
    html: pageOf(list(entry('One', ' class="on"') + entry('Two') + entry('Three'))),
    css,
  });
  assert.deepEqual(
    on.components.map(({ id, uses }) => [id, uses]),
    [['index', 3]],
  );
  assert.match(
    on.elements[0].html,
    /<li studio-component-index [^>]*class="on"><\/li><li studio-component-index [^>]*[^n]"><\/li>/u,
  );
  assert.match(on.components[0].css, /:host\(li\.on\) b \{ color: red \}/u);
  const first = splitComponentsOf({
    html: pageOf(list(entry('One', ' class="now cell"') + entry('Two', ' class="cell"'))),
    css: '',
  });
  assert.deepEqual(
    first.components.map(({ id, uses }) => [id, uses]),
    [['cell', 2]],
  );
  const inside = splitComponentsOf({
    html: pageOf(list(entry('One', '', ' class="on" aria-current="page"') + entry('Two') + entry('Three'))),
    css: '',
  });
  assert.equal(inside.components[0].uses, 3);
  assert.match(inside.components[0].html, /class="\{\{ art\(\) \}\}" \[attr\.aria-current\]="\w+\(\)"/u);
});

test('a state on a tag around one block leaves the block the component', () => {
  const row = (word, own = '') => `<li${own}><div class="tile"><b>${word}</b><p>${word} text</p><em>1</em></div></li>`;
  const html = pageOf(`<ol class="index">${row('One', ' class="big"')}${row('Two')}${row('Three')}</ol>`);
  assert.deepEqual(
    splitComponentsOf({ html, css: '' }).components.map(({ id, uses }) => [id, uses]),
    [['tile', 3]],
  );
});

test('an @if inside a component keeps its branches, its condition is one input for all that read it', () => {
  const row =
    '<li class="cell"><b>{{ one.name }}</b>@if (one.isNew && one.kind === "a") {<i>New</i>} @else {<i>Since {{ one.year }}</i>}' +
    '<p>Text</p>@if (one.isNew && one.kind === "a") {<u>!</u>}<studio-part ref="go" (click)="add(one)">Go</studio-part></li>';
  const { components, elements, refused } = splitComponentsOf({
    html: pageOf(`@for (one of all; track one) {${row}}`),
    css: '',
  });
  assert.deepEqual(refused, []);
  assert.deepEqual(summaryOf({ components }), [['cell', 1, ['bezeichnung', 'bedingung', 'year', 'beiclick']]]);
  assert.equal(
    components[0].html,
    '<b>{{ bezeichnung() }}</b>@if (bedingung()) {<i>New</i>} @else {<i>Since {{ year() }}</i>}<p>Text</p>' +
      '@if (bedingung()) {<u>!</u>}<studio-part ref="go" (click)="beiclick.emit($event)">Go</studio-part>',
  );
  assert.match(elements[0].html, /\[bedingung\]="one\.isNew && one\.kind === &quot;a&quot;"/u);
});

test('a loop inside a component keeps its item and track, its list is an input', () => {
  const box = (title, list, extra = '') =>
    `<div class="box"><h2 class="one">${title}</h2>@for (one of ${list}; track one.id; let at = $index) {<p>{{ at }} {{ one.name }}</p>} @empty {<p>None</p>}${extra}</div>`;
  const split = splitComponentsOf({ html: pageOf(box('A', 'news()') + box('B', 'olds()', '<i>x</i>')), css: '' });
  assert.deepEqual(summaryOf(split), [['box', 2, ['one2', 'news', 'mitzusatz']]]);
  assert.equal(
    split.components[0].html,
    '<h2 class="one">{{ one2() }}</h2>@for (one of news(); track one.id; let at = $index) {<p>{{ at }} {{ one.name }}</p>} @empty {<p>None</p>}@if (mitzusatz()) {<i>x</i>}',
  );
  assert.match(split.elements[0].html, /\[news\]="olds\(\)"/u);
});

test('what reads an inner and an outer name at once is refused, also in a component inside', () => {
  const reasonsOf = (inner, head = 'one of all(); track one.id') => {
    const box = (title) => `<div class="box"><h2>${title}</h2>@for (${head}) {${inner}}</div>`;
    const { components, refused } = splitComponentsOf({ html: pageOf(box('A') + box('B')), css: '' });

    return [components.map(({ id }) => id), refused.map(({ key }) => key)];
  };
  const refusedBox = [[], ['div.box']];
  assert.deepEqual(reasonsOf('<p>{{ price(one) }}</p>'), refusedBox);
  assert.deepEqual(reasonsOf('@if (one.id === chosen()) {<p>x</p>}'), refusedBox);
  assert.deepEqual(reasonsOf('<p [title]="one.name + chosen()">x</p>'), refusedBox);
  assert.deepEqual(reasonsOf('<p (click)="choose(one)">x</p>'), refusedBox);
  assert.deepEqual(reasonsOf('<p>x</p>', 'one of all(); track keyOf(one)'), refusedBox);
  const row = (text) => `<div class="row"><b>${text}</b><i>x</i></div>`;
  assert.deepEqual(reasonsOf(row('{{ price(one) }}')), [['row'], ['div.box']]);
  assert.deepEqual(reasonsOf(row('{{ one.name }}')), [['row', 'box'], []]);
});

test('a component in a loop of a component reads the item of that loop', () => {
  const box = (title, list) =>
    `<div class="box"><h2>${title}</h2>@for (one of ${list}; track one.id) {<div class="row"><b>{{ one.name }}</b><i>x</i></div>}</div>`;
  const { components } = splitComponentsOf({ html: pageOf(box('A', 'news()') + box('B', 'olds()')), css: '' });
  assert.match(
    components.find(({ id }) => id === 'box').html,
    /@for \(one of news\(\); track one\.id\) \{<div studio-component-row class="row" \[\w+\]="one\.name"><\/div>\}$/u,
  );
});

test('the state readers follow the branches and loops of a component', () => {
  const html =
    '@for (one of list(); track one) {<b>{{ one }}</b>} @empty {<i>None</i>}@if (word(); as own) {<u>{{ own }}</u>}@for (one of all; track one) {<s>{{ word() }}{{ one }}</s>}';
  assert.equal(
    filledTemplateOf(html, [
      ['[list]', '[]'],
      ['word', 'Hi'],
    ]).replaceAll(' ', ''),
    '<i>None</i><u>Hi</u>@for(oneofall;trackone){<s>{{word()}}{{one}}</s>}',
  );
  assert.match(
    filledTemplateOf('@for (one of all; track one) {<img [src]="word()">}', [['word', 'Hi']]),
    /\{<img src="Hi">\}/u,
  );
});

const knownOf = ({ components }) =>
  components.map(({ id, name, tag, html, css, slots }) => ({ id, name, tag, html, css, slots }));
const secondOf = (first, body, css = '') =>
  splitComponentsOf({ html: `<section data-section="more">${body}</section>`, css }, { known: knownOf(first) });

test('a new section takes a known component: one place, a missing piece and an outer value fit it', () => {
  const css = '.cell { color: red; } .cell h3 { margin: 0; } .cell .mark { color: blue; }';
  const first = splitComponentsOf({ html: pageOf(`${cell('One', '<b class="mark">New</b>')}${cell('Two')}`), css });
  const split = secondOf(first, `<ul>${cell('Six')}</ul><p>Else</p>`, css);
  assert.deepEqual(split.components, []);
  assert.deepEqual(split.reused, [{ id: 'cell', uses: 1 }]);
  assert.equal(
    split.elements[0].html,
    '<ul><li studio-component-cell titel="Six" text="Text Six" [mitmark]="false" class="cell"></li></ul><p>Else</p>',
  );
  assert.doesNotMatch(split.elements[0].css, /h3/u);
  assert.match(
    secondOf(first, '<li class="cell"><h3>{{ head() }}</h3><p>A</p><b class="mark">New</b></li>', css).elements[0].html,
    /\[titel\]="head\(\)" text="A" \[mitmark\]="true"/u,
  );
});

test('another look or anything left over is no known component, its name stays free', () => {
  const css = '.cell { color: red; } .cell h3 { margin: 0; }';
  const first = splitComponentsOf({ html: pageOf(cell('One') + cell('Two')), css });
  const idsOf = ({ components, reused }) => [components.map(({ id }) => id), reused];
  const two = cell('Three') + cell('Four');
  assert.deepEqual(idsOf(secondOf(first, two, css)), [[], [{ id: 'cell', uses: 2 }]]);
  for (const other of [`${css} .cell p { margin: 0; }`, '.cell { color: red; }', css.replace('red', 'blue')])
    assert.deepEqual(idsOf(secondOf(first, two, other)), [['cell-2'], []], other);
  const more = cell('Three', '<i>x</i>') + cell('Four', '<i>y</i>');
  assert.deepEqual(idsOf(secondOf(first, more, css)), [['cell-2'], []]);
  assert.deepEqual(idsOf(secondOf(first, two.replaceAll('<h3>', '<h3 title="x">'), css)), [['cell-2'], []]);
});

test('a known component with rows and another one inside takes any number of them', () => {
  const box = (title, cells) =>
    `<div class="box"><h2>${title}</h2><ul class="row">${cells.map((one) => cell(one)).join('')}</ul></div>`;
  const first = splitComponentsOf({
    html: pageOf(box('A', ['One', 'Two']) + box('B', ['Three', 'Four', 'Five'])),
    css: '',
  });
  const split = secondOf(first, `<p>x</p>${box('C', ['Six', 'Seven', 'Eight', 'Nine'])}`);
  assert.deepEqual(split.components, []);
  assert.deepEqual(split.reused, [
    { id: 'cell', uses: 4 },
    { id: 'box', uses: 1 },
  ]);
  assert.match(split.elements[0].html, /titel="C" \[eintraege\]="\[\{ titel: 'Six', text: 'Text Six' \}, .*'Nine'/u);
});

test('a known component takes a state, an event, a condition and a loop of the page as its inputs', () => {
  const row = (list, item, call, state = '') =>
    `<div class="row${state}"><b>${item}</b>@for (one of ${list}; track one.id) {<i [title]="one.name">{{ one.name }}</i>}@if (${list}.length) {<u>!</u>} @else {<s>0</s>}<button class="go" (click)="${call}">Go</button></div>`;
  const first = splitComponentsOf({
    html: pageOf(row('all()', 'A', 'open(1)', ' is-on') + row('few()', 'B', 'open(2)')),
    css: '',
  });
  assert.equal(first.components.length, 1);
  const split = secondOf(first, `<h2>x</h2>${row('best()', 'C', 'shut($event)')}`);
  assert.deepEqual(split.components, []);
  const [, attributes] = /studio-component-row (.*?)><\/div>/u.exec(split.elements[0].html);
  assert.match(attributes, /"best\(\)"/u);
  assert.match(attributes, /"best\(\)\.length"/u);
  assert.match(attributes, /\(beiclick\)="shut\(\$event\)"/u);
  assert.deepEqual(secondOf(first, row('best()', 'C', 'x()').replaceAll('one', 'it')).reused, []);
});

test('a rule that asks for a class the place has not is no other look, nor is one written with other spaces', () => {
  const css =
    '.cell { animation: in 1s; }\n@keyframes in {\n  from {\n    opacity: 0;\n  }\n}\n.cell.isOn { color: red; } .cell b { margin: 0; }';
  const row = (state = '') => `<li class="cell"${state}><b>{{ one.a }}</b><studio-part ref="go">Go</studio-part></li>`;
  const loop = (state) => `@for (one of all; track one) {${row(state)}}`;
  const first = splitComponentsOf({ html: pageOf(loop(' [class.isOn]="one.on"')), css });
  assert.deepEqual(summaryOf(first), [['cell', 1, ['a']]]);
  const late = css.replaceAll('\n', ' ').replaceAll(/ {2,}/gu, ' ');
  assert.deepEqual(secondOf(first, loop(), `.other { color: blue; } ${late}`).reused, [{ id: 'cell', uses: 1 }]);
  assert.deepEqual(secondOf(first, loop(), late.replace(/\.cell\.isOn \{[^}]*\}/u, '')).reused, [
    { id: 'cell', uses: 1 },
  ]);
  assert.deepEqual(
    secondOf(first, loop(' [class.isOn]="one.on"'), late.replace(/\.cell\.isOn \{[^}]*\}/u, '')).reused,
    [],
  );
});
