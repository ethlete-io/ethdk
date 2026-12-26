import { Scanner } from '@tailwindcss/oxide';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { filledTemplateOf } from './baustein-inputs.mjs';
import { joinedCssOf, splitComponentFilesOf, splitComponentsOf } from './split-components.mjs';
import { hostLookOf, taggedOf } from './split-host-look.mjs';
import { tailwindPageOf } from './split-tailwind.mjs';

const pageOf = (body) => `<section data-section="list" data-name="List">${body}</section>`;
const cell = (title, extra = '') => `<li class="cell"><h3>${title}</h3><p>Text ${title}</p>${extra}</li>`;
const summaryOf = ({ components }) => components.map(({ id, uses, inputs }) => [id, uses, inputs]);

test('places built alike become one component, their differences inputs, a missing piece an @if', () => {
  const html = pageOf(`<ul class="row">${cell('One', '<b class="mark">New</b>')}${cell('Two')}</ul>`);
  const split = splitComponentsOf({ html, css: '.row { gap: 4px; } .cell { color: red; } .cell h3 { margin: 0; }' });
  assert.deepEqual(summaryOf(split), [['cell', 2, ['titel', 'text', 'mitmark']]]);
  const [{ html: markup, css }] = split.components;
  assert.equal(markup, '<h3>{{ titel() }}</h3>\n<p>{{ text() }}</p>\n@if (mitmark()) {\n  <b class="mark">New</b>\n}');
  assert.match(css, /:host\(\.cell\) h3 \{ margin: 0 \}/u);
  assert.match(
    split.elements[0].html,
    /<li studio-component-cell titel="Two" text="Text Two" \[mitmark\]="false"><\/li>/u,
  );
  assert.deepEqual(hostLookOf(split.components[0].source), { looks: [{ classes: 'cell' }] });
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
    /@for \(eintrag of eintraege\(\); track \$index\) \{\n\s+<li studio-component-cell/u,
  );
});

test('a row of a loop is a component, what it reads from outside an input and its event an output', () => {
  const row = '<li class="cell"><b>{{ price(one.cost) }}</b><i>x</i><button (click)="add(one)">Add</button></li>';
  const split = splitComponentsOf({ html: pageOf(`@for (one of all; track one) {${row}}`), css: '' });
  assert.deepEqual(summaryOf(split), [['cell', 1, ['text', 'beiclick']]]);
  assert.match(split.elements[0].html, /\[text\]="price\(one\.cost\)" \(beiclick\)="add\(one\)"/u);
});

test('once used pieces stay; wrong agent data changes nothing, a name is taken', () => {
  const html = pageOf(`<button class="go">A</button>${cell('One')}${cell('Two')}`);
  const names = (agent) => splitComponentsOf({ html, css: '' }, { agent }).components.map(({ name }) => name);
  assert.deepEqual(names({}), ['Baustein']);
  assert.deepEqual(names({ names: { nothing: 'X', 'li.cell': 4 }, same: [['li.cell', 'li.gone'], 3] }), ['Baustein']);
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
    `<li class="cell"><b class="cell-title">${word}</b><i title="${word}!"><span style="width: ${width}%">x</span></i><u class="cell-label">${word}?</u></li>`;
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
  assert.match(own.html, /<button studio-component-/u);
});

test('a self-closing tag inside a component is closed again', () => {
  const icon = '<svg viewBox="0 0 4 4"><circle r="2" /><path d="M0 0" /></svg>';
  const split = splitComponentsOf({ html: pageOf(`${cell('One', icon)}${cell('Two', icon)}`), css: '' });
  assert.match(
    split.components[0].html,
    /<svg viewBox="0 0 4 4">\n {2}<circle r="2"><\/circle>\n {2}<path d="M0 0"><\/path>\n<\/svg>$/u,
  );
});

test('an image, its label and an icon that differ are inputs', () => {
  const media = (source, label) =>
    `<studio-media kind="image" ${source} purpose="Cover" aspect="2:3" label="${label}"></studio-media>`;
  const tile = (source, icon) =>
    `<li class="tile">${media(source, `Bild ${icon}`)}<b>${icon}</b><studio-icon name="${icon}"></studio-icon></li>`;
  const split = splitComponentsOf({
    html: pageOf(`${tile('asset="one"', 'play')}${tile('asset="two"', 'star')}`),
    css: '',
  });
  assert.deepEqual(summaryOf(split), [['tile', 2, ['bild', 'alternativtext', 'text', 'symbol']]]);
  const [{ html }] = split.components;
  assert.match(
    html,
    /<studio-media kind="image" \[asset\]="bild\(\)" purpose="Cover" aspect="2:3" \[label\]="alternativtext\(\)">/u,
  );
  assert.match(html, /<studio-icon \[name\]="\w+\(\)">/u);
  assert.match(split.elements[0].html, /studio-component-tile bild="two"/u);
});

test('what differs between two pictures of a component reaches the picture, one without the attribute stays without it', () => {
  const tile = (more) => `<li class="tile"><studio-media asset="one"${more}></studio-media><b>A</b><i>x</i></li>`;
  const split = splitComponentsOf({
    html: pageOf(`${tile(' kind="image" purpose="Plan" aspect="1:2" fit="contain"')}${tile('')}`),
    css: '',
  });
  assert.match(
    split.components[0].html,
    /<studio-media asset="one" \[kind\]="medium\(\)" \[purpose\]="zweck\(\)" \[aspect\]="seitenverhaeltnis\(\)" \[fit\]="einpassung\(\)">/u,
  );
  assert.match(
    split.elements[0].html,
    /<li studio-component-tile medium="image" zweck="Plan" seitenverhaeltnis="1:2" einpassung="contain"><\/li><li studio-component-tile einpassung="cover">/u,
  );
  assert.deepEqual(hostLookOf(split.components[0].source), { looks: [{ classes: 'tile' }] });
});

test('a picture whose asset is bound in the page is cut into a component with an input', () => {
  const tile = (film) =>
    `<li class="tile"><studio-media kind="image" [asset]="${film}.poster" purpose="Cover" aspect="2:3"></studio-media><b>A</b><i>x</i></li>`;
  const split = splitComponentsOf({ html: pageOf(`${tile('film')}${tile('other')}`), css: '' });
  assert.deepEqual(split.refused, []);
  assert.match(
    split.components[0].html,
    /<studio-media kind="image" purpose="Cover" aspect="2:3" \[asset\]="posterwert\(\)">/u,
  );
});

test('a void tag written with a slash gets no end tag inside a component', () => {
  const split = splitComponentsOf({ html: pageOf(`${cell('One', '<br />')}${cell('Two', '<br />')}`), css: '' });
  assert.match(split.components[0].html, /<br>$/u);
});

test('the class of a connected element is one of the files, and a section that stays markup is named', () => {
  const html =
    '<section data-section="search"><input #field><p>A</p></section>' +
    '<section data-section="go"><button (click)="field.focus()">Go</button></section>' +
    '<section data-section="stays" #own="ngForm"><p>B</p></section>';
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

const marked = (html, name) => html.replace(/^<[\w-]+/u, `$& data-component="${name}"`);

test('an area is a component where the agent marks it, under the name it gives; without a mark it stays', () => {
  const css = '.stage { gap: 1px; } .stage p { margin: 0; }';
  const pageWith = (stage, side) =>
    pageOf(`<div class="wrap"><h2>All</h2>${stage}${side}<p>Text</p><a href="#">More</a></div>`);
  const [stage, side] = [area('stage', 'One'), area('side', 'Two')];
  assert.deepEqual(splitComponentsOf({ html: pageWith(stage, side), css }).components, []);
  const html = pageWith(marked(stage, 'Offene Aufträge'), marked(side, 'Heute im Haus'));
  const { components, elements } = splitComponentsOf({ html, css });
  assert.deepEqual(
    components.map(({ id, name, uses }) => [id, name, uses]),
    [
      ['offene-auftraege', 'Offene Aufträge', 1],
      ['heute-im-haus', 'Heute im Haus', 1],
    ],
  );
  assert.match(
    elements[0].html,
    /<div studio-component-offene-auftraege data-component="Offene Aufträge"><\/div>.*<p>Text<\/p><a href="#">More<\/a>/u,
  );
  assert.deepEqual(hostLookOf(components[0].source), { looks: [{ classes: 'stage' }] });
  assert.match(components[0].css, /:host\(\.stage\) p/u);
});

test('the mark makes a thing of one piece a component, and joins places that are built or styled differently', () => {
  const html = pageOf(
    '<nav><a class="go" href="#a" data-component="Weg">A</a><a class="now big" href="#b" data-component="Weg"><i>1</i>B</a></nav>' +
      '<p class="go">Text</p><p class="go">Text b</p>',
  );
  const split = splitComponentsOf({ html, css: '' });
  assert.deepEqual(
    split.components.map(({ name, uses }) => [name, uses]),
    [['Weg', 2]],
  );
});

test('a piece that becomes no component takes no number from the ones that do', () => {
  const field = (value) => `<label class="field"><b>Name</b><input ${value}><i>Text</i></label>`;
  const html = pageOf(`${field('')}${field('[value]="name()"')}${cell('One')}${cell('Two')}`);
  const { components, refused } = splitComponentsOf({ html, css: '' });
  assert.deepEqual([components.map(({ name }) => name), refused.length], [['Baustein'], 1]);
});

test('a mark on a tag that cannot be a component is refused with the reason', () => {
  const html = `<section data-section="list" data-name="List" data-component="Liste">${marked(cell('One'), 'Eintrag')}</section>`;
  assert.deepEqual(splitComponentsOf({ html, css: '' }).refused, [
    { key: 'section', mark: 'Liste', reason: 'Liste: a component cannot stand on this tag' },
  ]);
});

test('unmarked places join a marked place with the same build and look', () => {
  const html = pageOf(marked(cell('One'), 'Teil') + cell('Two') + cell('Three'));
  const { components } = splitComponentsOf({ html, css: '' });
  assert.deepEqual(
    components.map(({ name, uses }) => [name, uses]),
    [['Teil', 3]],
  );
});

test('unmarked places with a different look form their own repeat', () => {
  const variant = (word) => cell(word).replace('<h3>', '<h3 class="other">');
  const html = pageOf(marked(cell('One'), 'Teil') + variant('Two') + variant('Three'));
  const { components } = splitComponentsOf({ html, css: '' });
  assert.deepEqual(
    components.map(({ name, uses }) => [name, uses]),
    [
      ['Teil', 1],
      ['Baustein', 2],
    ],
  );
});

test('unmarked places with a different contextual rule stay separate even with the same classes', () => {
  const html = sectionOf('one', marked(cell('One'), 'Teil')) + sectionOf('two', cell('Two') + cell('Three'));
  const css = '[data-section="one"] h3 { opacity: .7; }';
  const { components } = splitComponentsOf({ html, css });
  assert.deepEqual(
    components.map(({ name, uses }) => [name, uses]),
    [
      ['Teil', 1],
      ['Baustein', 2],
    ],
  );
});

test('a mark with the name of a known component places it, also where the piece is built differently', () => {
  const first = splitComponentsOf({
    html: pageOf(marked(cell('One'), 'Eintrag') + marked(cell('Two'), 'Eintrag')),
    css: '',
  });
  const known = first.components;
  const html = pageOf(marked('<li class="other"><h3>Three</h3><em>new</em></li>', 'Eintrag'));
  const next = splitComponentsOf({ html, css: '' }, { known });
  assert.deepEqual(next.components, []);
  assert.deepEqual(
    next.widened.map(({ id, uses }) => [id, uses]),
    [['eintrag', 1]],
  );
});

test('a repeated link can be a component while one rendered element and a list of components stay inline', () => {
  const link = '<li class="tag"><a href="#"><span>A</span><span>3</span></a></li>';
  const picture = '<div class="shot"><i class="shade"></i><img src="assets/a.png"></div>';
  const list = `<ul class="row">${cell('One')}${cell('Two')}</ul>`;
  const drawn = (links) =>
    splitComponentsOf({ html: pageOf(links + picture + picture + list + list), css: '' }).components.map(
      ({ id }) => id,
    );
  assert.deepEqual(drawn(`<nav><ul>${link + link}</ul></nav>`).sort(), ['cell', 'tag']);
  assert.deepEqual(drawn(link + link).sort(), ['cell', 'tag']);
});

for (const [outer, inner] of [
  ['h2', 'span'],
  ['div', 'small'],
]) {
  test(`two bound inline texts in ${outer} stay at their places in a repeat and under an explicit mark`, () => {
    const pair = `<${outer} class="pair"><${inner}>{{ one.a }}</${inner}><${inner}>{{ one.b }}</${inner}></${outer}>`;
    const html = pageOf(`@for (one of all; track one) {${pair}${marked(pair, 'Teil')}}`);
    const { components, elements } = splitComponentsOf({ html, css: '' });
    assert.deepEqual(components, []);
    assert.equal(elements[0].html.match(/\{\{ one\.a \}\}/gu)?.length, 2);
    assert.equal(elements[0].html.match(/\{\{ one\.b \}\}/gu)?.length, 2);
  });
}

test('a mark on a group below the size threshold is refused with its name', () => {
  const html = pageOf(marked('<div class="pair"><span>{{ a }}</span><span>{{ b }}</span></div>', 'Teil'));
  const { components, refused } = splitComponentsOf({ html, css: '' });
  assert.deepEqual(components, []);
  assert.deepEqual(refused, [{ key: 'div.pair', mark: 'Teil', reason: 'Teil: a component is too small' }]);
});

const usesIn = (html, css = '', more = {}) =>
  splitComponentsOf({ html: pageOf(html), css, ...more }).components.map(({ uses }) => uses);

test('a repeated link or button with just a label is a component wherever it repeats, an SDK control is none', () => {
  const links = '<a class="item" href="#a">A</a><a class="item" href="#b">B</a>';
  const buttons = ['A', 'B'].map((one) => `<button class="item"><studio-icon name="x"></studio-icon>${one}</button>`);
  for (const items of [links, buttons.join('')]) {
    assert.deepEqual(usesIn(`<div>${items}</div>`), [2]);
    assert.deepEqual(usesIn(`<nav>${items}</nav>`), [2]);
  }
  assert.deepEqual(usesIn(buttons.join('').replaceAll('<button', '<button et-button')), []);
  assert.deepEqual(usesIn(buttons[0]), []);
});

test('a repeated link around more than a label is a component wherever it stands', () => {
  const link = (text) => `<a class="item" href="#a"><img src="assets/a.png"><span>${text}</span></a>`;
  assert.deepEqual(usesIn(`<div>${link('A')}${link('B')}</div>`), [2]);
  assert.deepEqual(
    usesIn(`<ul><li data-component="Platz">${link('A')}</li><li data-component="Platz">${link('B')}</li></ul>`),
    [2],
  );
});

test('two bare texts that repeat are a component only when the element around them paints a box of its own', () => {
  const pair = (name) => `<div class="${name}"><span>A</span><strong>1</strong></div>`;
  const html = `<div class="row">${pair('item')}${pair('item')}</div>`;
  for (const css of [
    '.item { background: #eee; }',
    '.row > .item { border: 1px solid red; }',
    '.item { box-shadow: 0 1px 2px black; }',
    '.item { outline: 2px solid red; }',
    '@media (max-width: 600px) { .item { border-top: 1px solid red; } }',
  ])
    assert.deepEqual(usesIn(html, css), [2], css);
  for (const css of [
    '.item { color: red; padding: 1rem; }',
    '.row { background: #eee; }',
    '.item span { background: #eee; }',
    '.item:hover { background: #eee; }',
    '.item { background: none; border: 0; box-shadow: none; outline: none; }',
    '.item { border-color: red; }',
    '.item { background: #eee; } .row .item { background: transparent; }',
  ])
    assert.deepEqual(usesIn(html, css), [], css);
});

test('a utility paints the box of two bare texts like a rule does', async () => {
  const drawn = async (names) => {
    const one = `<div class="${names}"><span>A</span><strong>1</strong></div>`;
    const page = await tailwindPageOf(tmpdir(), { html: pageOf(`<div>${one}${one}</div>`), css: '' });

    return splitComponentsOf(page).components.map(({ uses }) => uses);
  };
  for (const names of ['bg-(--et-surface-background)', 'p-2 border', 'shadow-md', 'ring-1', 'max-md:border-b'])
    assert.deepEqual(await drawn(names), [2], names);
  for (const names of ['p-2 text-md', 'bg-transparent', 'border-0', 'shadow-none', 'hover:border', 'divide-y'])
    assert.deepEqual(await drawn(names), [], names);
});

test('a place that shares too little with the places it is built like stays apart', () => {
  const more = (text) => `<div class="item"><span>${text}</span><strong>1</strong><small>x</small></div>`;
  const html = `<div>${more('A')}${more('B')}<div class="item"><span>C</span><strong>1</strong></div></div>`;
  assert.deepEqual(usesIn(html), [2]);
});

test('repeated tags without a look of their own are no component, a rule that finds them by more than the tag is a look', () => {
  const html = pageOf('<ul class="plan"><li><b>A</b><i>1</i><u>x</u></li><li><b>B</b><i>2</i><u>x</u></li></ul>');
  const countOf = (css) => splitComponentsOf({ html, css }).components.length;
  assert.equal(countOf(''), 0);
  assert.equal(countOf('li, b { margin: 0; } * { padding: 0; } .plan { gap: 1px; }'), 0);
  assert.equal(countOf('.plan li { margin: 0; }'), 1);
});

test('names, texts and kinds of tags do not change a split', () => {
  const drawn = ({ row, box, head, line, names: [a, b, c], words }) => {
    const item = (word) =>
      `<${row} class="${a}"><${head}>${word}</${head}><${line}>${word} 2</${line}><u>x</u></${row}>`;
    const block = (word) =>
      `<${box} class="${b}"><${line}>${word}</${line}><${line}>${word} 3</${line}><${line}>${word} 4</${line}></${box}>`;

    return pageOf(
      item(words[0]) +
        item(words[1]) +
        marked(block(words[2]), 'Teil') +
        `<${box} class="${c}">@for (one of list; track one) {<${row}><${line} class="${c}-in">{{ one }}</${line}><b>x</b><i>y</i></${row}>}</${box}>`,
    );
  };
  const shapeOf = (page) =>
    splitComponentsOf({ html: drawn(page), css: '' }).components.map(({ uses, inputs }) => [uses, inputs.length]);
  const one = {
    row: 'li',
    box: 'nav',
    head: 'h3',
    line: 'a',
    names: ['card', 'menu', 'slides'],
    words: ['Shop', 'Cart', 'Home'],
  };
  const two = {
    row: 'div',
    box: 'div',
    head: 'em',
    line: 'span',
    names: ['q', 'zz', 'k'],
    words: ['Säge', 'Amt', 'Tor'],
  };
  assert.equal(shapeOf(one).length, 3);
  assert.deepEqual(shapeOf(one), shapeOf(two));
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

test('places of one class that share only a title are two components', () => {
  const head = (title, extra) => `<div class="head"><h2>${title}</h2>${extra}</div>`;
  const html = pageOf(
    head('A', '<p>Text</p>') +
      head('B', '<p>Text b</p>') +
      head('C', '<a href="#">All<i></i></a>') +
      head('D', '<a href="#">More<i></i></a>'),
  );
  assert.deepEqual(
    splitComponentsOf({ html, css: '' }).components.map(({ id, uses }) => [id, uses]),
    [
      ['head', 2],
      ['head-2', 2],
    ],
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
    /<li studio-component-index bild[^>]*><\/li><li studio-component-index aussehen="aussehen-2" [^>]*><\/li>/u,
  );
  assert.deepEqual(hostLookOf(on.components[0].source), {
    input: 'aussehen',
    looks: [{ classes: 'on' }, { word: 'aussehen-2', classes: '' }],
  });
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
  assert.match(
    inside.components[0].html,
    /class="\{\{ zustand\(\) \? `on` : `` \}\}" \[attr\.aria-current\]="\w+\(\)"/u,
  );
});

test('a state on a tag around one block leaves the block the component', () => {
  const row = (word, own = '') => `<li${own}><div class="tile"><b>${word}</b><p>${word} text</p><em>1</em></div></li>`;
  const html = pageOf(`<ol class="index">${row('One', ' class="big"')}${row('Two')}${row('Three')}</ol>`);
  assert.deepEqual(
    splitComponentsOf({ html, css: '' }).components.map(({ id, uses }) => [id, uses]),
    [['tile', 3]],
  );
});

for (const [outer, first, second] of [
  ['article', 'h3', 'p'],
  ['li', 'div', 'div'],
]) {
  test(`one named flag controls matching class differences inside ${outer} and is read on reuse`, () => {
    const token = outer === 'article' ? "after:content-['x']" : 'after:content-["x"]';
    const quote = outer === 'article' ? '"' : "'";
    const variant = (word, on) =>
      `<${outer} class="unit"><${first} class=${quote}a ${on ? token : 'opacity-50'}${quote}>${word}</${first}><${second} class="b ${on ? 'font-bold' : 'font-normal'}">=${word}</${second}></${outer}>`;
    const selector = token.replace(/[^\w-]/gu, '\\$&');
    const css = `.a.${selector} { opacity: 1; } .a.opacity-50 { opacity: .5; }`;
    const { components, elements } = splitComponentsOf({ html: pageOf(variant('A', true) + variant('B', false)), css });
    assert.equal(components.length, 1);
    const [component] = components;
    const states = component.slots.filter(({ type }) => type === 'flag');
    assert.equal(states.length, 1);
    assert.ok(component.slots.every(({ type }) => type !== 'class'));
    const [state] = states;
    assert.equal(component.html.split(`${state.name}()`).length, 3);
    assert.ok(component.html.includes(token));
    const candidates = new Scanner({}).scanFiles([{ content: component.html, extension: 'html' }]);
    for (const candidate of [token, 'opacity-50', 'font-bold', 'font-normal'])
      assert.ok(candidates.includes(candidate), candidate);
    assert.match(component.css, /opacity: 1/u);
    assert.match(component.css, /opacity: \.5/u);
    assert.match(elements[0].html, new RegExp(`\\[${state.name}\\]="true"`, 'u'));
    assert.match(elements[0].html, new RegExp(`\\[${state.name}\\]="false"`, 'u'));
    for (const on of [true, false]) {
      const next = splitComponentsOf({ html: pageOf(variant('C', on)), css }, { known: components });
      assert.deepEqual(next.reused, [{ id: component.id, uses: 1 }]);
      assert.deepEqual(next.widened, []);
      assert.match(next.elements[0].html, new RegExp(`\\[${state.name}\\]="${!on}"`, 'u'));
      const filled = filledTemplateOf(component.html, [[`[${state.name}]`, String(!on)]], component.source);
      assert.ok(filled.includes(`class="a ${on ? token.replaceAll('"', '&quot;') : 'opacity-50'}"`), filled);
      assert.match(filled, on ? /class="b font-bold"/u : /class="b font-normal"/u);
    }
  });
}

test('independent class changes keep unmarked repeats in separate groups', () => {
  const place = (word, a, b) => `<div class="unit"><p class="a ${a}">${word}</p><p class="b ${b}">=${word}</p></div>`;
  const html = pageOf(place('A', 'x', 'y') + place('B', 'x', 'z') + place('C', 'w', 'y') + place('D', 'w', 'z'));
  const { components } = splitComponentsOf({ html, css: '' });
  assert.deepEqual(
    components.map(({ uses, slots }) => [uses, slots.filter(({ type }) => type === 'flag').length]),
    [
      [2, 1],
      [2, 1],
    ],
  );
});

test('a later section leaves a place out of a known component that a split at once leaves out too', () => {
  const place = (word, a, b) => `<div class="unit"><p class="a ${a}">${word}</p><p class="b ${b}">=${word}</p></div>`;
  const start = place('A', 'x', 'y') + place('B', 'x', 'z');
  const later = place('C', 'w', 'y');
  const usesOf = ({ components }) => components.map(({ uses }) => uses);
  assert.deepEqual(usesOf(splitComponentsOf({ html: pageOf(start + later), css: '' })), [2]);
  const { components: known } = splitComponentsOf({ html: pageOf(start), css: '' });
  const next = splitComponentsOf({ html: pageOf(place('D', 'x', 'z') + later), css: '' }, { known });
  assert.deepEqual([next.reused, next.widened], [[{ id: known[0].id, uses: 1 }], []]);
  assert.ok(next.elements[0].html.includes(later), next.elements[0].html);
});

test('an inner group is built before every containing place of its outer group', () => {
  const inner = marked('<div class="inside"><b>A</b><p>B</p></div>', 'Innen');
  const outer = (text, more = '') =>
    marked(`<div class="outside"><h2>${text}</h2><p>=${text}</p>${more}</div>`, 'Aussen');
  const html = pageOf(outer('A', inner) + `<div><div><div>${outer('B')}</div></div></div>`);
  const { components, elements } = splitComponentsOf({ html, css: '' });
  assert.deepEqual(
    components.map(({ id }) => id),
    ['innen', 'aussen'],
  );
  const outside = components[1];
  assert.match(outside.html, /@if \(\w+\(\)\) \{\n\s+<div studio-component-innen/u);
  const [flag] = outside.slots.filter(({ type }) => type === 'flag');
  assert.ok(elements[0].html.includes(`[${flag.name}]="true"`));
  assert.ok(elements[0].html.includes(`[${flag.name}]="false"`));
});

const insideDifferentParts = (left, right) =>
  marked(`<article class="first"><h2>A</h2>${left}</article>`, 'Erster') +
  marked(`<aside class="second"><b>B</b>${right}<p>C</p></aside>`, 'Zweiter');

const expandPlaced = (html, components) =>
  html.replace(/<([\w-]+) studio-component-([\w-]+)([^>]*)><\/\1>/gu, (_, tag, id, attrs) => {
    const component = components.find((one) => one.id === id);
    const inputs = new Set(component.slots.map(({ name }) => name));
    const own = [];
    const given = [];
    for (const [attribute, name, value] of attrs.matchAll(/ ([^\s=]+)="([^"]*)"/gu)) {
      if (inputs.has(name.replace(/^\[|\]$/gu, ''))) given.push([name, value]);
      else if (name !== 'data-component') own.push(attribute);
    }

    return `<${tag}${own.join('')}>${expandPlaced(filledTemplateOf(component.html, given, component.source), components)}</${tag}>`;
  });

for (const [tag, body, classes] of [
  ['div', (word, index) => `<h3 class="a ${index ? 'on' : 'off'}">${word}</h3><p class="b">=${word}</p>`, ['x', 'y']],
  ['ul', (word) => `<li><b>${word}</b><p>=${word}</p></li><li>Z</li>`, ['', '']],
]) {
  test(`one ${tag} group is shared inside different parts, with the original rendered markup`, () => {
    const place = (word, index) =>
      `<${tag}${classes[index] ? ` class="${classes[index]}"` : ''}>${body(word, index)}</${tag}>`;
    const html = pageOf(insideDifferentParts(place('C', 0), place('D', 1)));
    const css = '.a { opacity: .8; } .x { margin: 0; } .y { margin: 1px; }';
    const split = splitComponentsOf({ html, css });
    const [shared, ...outer] = split.components;
    assert.equal(split.components.length, 3);
    assert.deepEqual([shared.tag, shared.uses], [tag, 2]);
    assert.deepEqual(
      outer.map(({ id }) => id),
      ['erster', 'zweiter'],
    );
    for (const part of outer) assert.ok(part.html.includes(`studio-component-${shared.id}`), part.html);
    if (tag === 'div') {
      assert.match(shared.css, /\.a \{ opacity: \.8 \}/u);
      assert.equal(shared.slots.filter(({ type }) => type === 'flag').length, 1);
    }
    const drawn = taggedOf([...split.components, ...split.elements]);
    assert.equal(
      expandPlaced(drawn.at(-1).html, drawn.slice(0, -1)).replaceAll(/\n */gu, ''),
      html.replace(/^<section[^>]*>|<\/section>$| data-component="[^"]*"/gu, ''),
    );

    for (const part of [...split.elements, ...split.components])
      assert.deepEqual(splitComponentsOf(part).components, [], part.html);
  });
}

test('repeats nested in two inferred parts use a single shared component', () => {
  const part = (outer, inner) =>
    `<div class="${outer}"><h2>${outer}</h2><ul>${['A', 'B']
      .map((word) => `<li class="${inner}"><h3>${word}</h3><p>=${word}</p></li>`)
      .join('')}</ul></div>`;
  const html = pageOf(part('first', 'x').repeat(2) + part('second', 'y').repeat(2));
  const { components } = splitComponentsOf({ html, css: '' });
  assert.deepEqual(
    components.map(({ id, uses }) => [id, uses]),
    [
      ['x', 8],
      ['first', 2],
      ['second', 2],
    ],
  );
  for (const { html } of components.slice(1)) assert.match(html, /<li studio-component-x\b/u);
});

test('a shared group below the size threshold stays inline inside each part', () => {
  const pair = '<div><span>{{ a }}</span><span>{{ b }}</span></div>';
  const { components } = splitComponentsOf({ html: pageOf(insideDifferentParts(pair, pair)), css: '' });
  assert.deepEqual(
    components.map(({ id }) => id),
    ['erster', 'zweiter'],
  );
  for (const { html } of components)
    assert.match(html, /<div>\n {2}<span>\{\{ a\(\) \}\}<\/span>\n {2}<span>\{\{ b\(\) \}\}<\/span>\n<\/div>/u);
});

test('sharing inside different parts keeps independent class changes apart', () => {
  const part = (word, a, b) => `<div><h3 class="a ${a}">${word}</h3><p class="b ${b}">=${word}</p></div>`;
  const html = pageOf(
    insideDifferentParts(part('D', 'x', 'y') + part('E', 'x', 'z'), part('F', 'w', 'y') + part('G', 'w', 'z')),
  );
  const { components } = splitComponentsOf({ html, css: '' });
  const shared = components.filter(({ tag }) => tag === 'div');
  assert.deepEqual(
    shared.map(({ uses }) => uses),
    [2, 2],
  );
  const outer = components.filter(({ tag }) => tag !== 'div');
  assert.equal(outer.length, 2);
  for (const [index, { html }] of outer.entries()) {
    assert.ok(html.includes(`studio-component-${shared[index].id}`), html);
    assert.ok(!html.includes(`studio-component-${shared[1 - index].id}`), html);
  }
});

test('a contextual rule that would reach the other place prevents sharing', () => {
  const pair = '<div><h3>A</h3><p>B</p></div>';
  const html =
    sectionOf('one', marked(`<article><h2>A</h2>${pair}</article>`, 'Erster')) +
    sectionOf('two', marked(`<aside><b>B</b>${pair}<p>C</p></aside>`, 'Zweiter'));
  const css = '[data-section="one"] h3 { opacity: .7; }';
  const { components } = splitComponentsOf({ html, css });
  assert.deepEqual(
    components.map(({ id }) => id),
    ['erster', 'zweiter'],
  );
});

test('an @if inside a component keeps its branches, its condition is one input for all that read it', () => {
  const row =
    '<li class="cell"><b>{{ one.name }}</b>@if (one.isNew && one.kind === "a") {<i>New</i>} @else {<i>Since {{ one.year }}</i>}' +
    '<p>Text</p>@if (one.isNew && one.kind === "a") {<u>!</u>}<button et-button type="button" (click)="add(one)">Go</button></li>';
  const { components, elements, refused } = splitComponentsOf({
    html: pageOf(`@for (one of all; track one) {${row}}`),
    css: '',
  });
  assert.deepEqual(refused, []);
  assert.deepEqual(summaryOf({ components }), [['cell', 1, ['bezeichnung', 'bedingung', 'year', 'beiclick']]]);
  assert.equal(
    components[0].html,
    '<b>{{ bezeichnung() }}</b>\n@if (bedingung()) {\n  <i>New</i>\n} @else {\n  <i>Since {{ year() }}</i>\n}\n<p>Text</p>\n' +
      '@if (bedingung()) {\n  <u>!</u>\n}\n<button et-button type="button" (click)="beiclick.emit($event)">Go</button>',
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
    '<h2 class="one">{{ one2() }}</h2>\n@for (one of news(); track one.id; let at = $index) {\n  <p>{{ at }} {{ one.name }}</p>\n} @empty {\n  <p>None</p>\n}\n@if (mitzusatz()) {\n  <i>x</i>\n}',
  );
  assert.match(split.elements[0].html, /\[news\]="olds\(\)"/u);
});

test('a method that is shown or a track that reads an inner and an outer name is refused, also in a component inside; the rest is cut', () => {
  const reasonsOf = (inner, head = 'one of all(); track one.id') => {
    const box = (title) => `<div class="box"><h2>${title}</h2>@for (${head}) {${inner}}</div>`;
    const { components, refused } = splitComponentsOf({ html: pageOf(box('A') + box('B')), css: '' });

    return [components.map(({ id }) => id), refused.map(({ key }) => key)];
  };
  const refusedBox = [[], ['div.box']];
  assert.deepEqual(reasonsOf('<p>{{ price(one) }}</p>'), refusedBox);
  assert.deepEqual(reasonsOf('@if (one.id === chosen()) {<p>x</p>}'), [['box'], []]);
  assert.deepEqual(reasonsOf('<p [title]="one.name + chosen()">x</p>'), [['box'], []]);
  assert.deepEqual(reasonsOf('<p (click)="choose(one)">x</p>'), [['box'], []]);
  assert.deepEqual(reasonsOf('<p>x</p>', 'one of all(); track keyOf(one)'), refusedBox);
  const row = (text) => `<div class="row"><b>${text}</b><i>x</i><u>y</u></div>`;
  assert.deepEqual(reasonsOf(row('{{ price(one) }}')), [['row'], ['div.box']]);
  assert.deepEqual(reasonsOf(row('{{ one.name }}')), [['row', 'box'], []]);
});

test('a component in a loop of a component reads the item of that loop', () => {
  const box = (title, list) =>
    `<div class="box"><h2>${title}</h2>@for (one of ${list}; track one.id) {<div class="row"><b>{{ one.name }}</b><i>x</i><u>y</u></div>}</div>`;
  const { components } = splitComponentsOf({ html: pageOf(box('A', 'news()') + box('B', 'olds()')), css: '' });
  assert.match(
    components.find(({ id }) => id === 'box').html,
    /@for \(one of news\(\); track one\.id\) \{\n\s+<div studio-component-row \[\w+\]="one\.name"><\/div>\n\}$/u,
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
  components.map(({ id, name, tag, html, css, source, slots }) => ({ id, name, tag, html, css, source, slots }));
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
    '<ul><li studio-component-cell titel="Six" text="Text Six" [mitmark]="false"></li></ul><p>Else</p>',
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
  const row = (state = '') =>
    `<li class="cell"${state}><b>{{ one.a }}</b><button et-button type="button">Go</button></li>`;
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

const widenedOf = (first, body, css = '') =>
  splitComponentsOf(
    { html: `<section data-section="more">${body}</section>`, css },
    {
      known: first.components.map(({ id, key, tag, html, css: own, source, slots, classes }) => ({
        id,
        key,
        tag,
        html,
        css: own,
        source,
        slots,
        classes,
      })),
    },
  );
const shownOf = ({ components, widened, elements }) => [
  components.map(({ id }) => id),
  widened.map(({ id, uses, slots }) => [id, uses, slots.map((slot) => [slot.name, slot.type, slot.default])]),
  [...elements[0].html.matchAll(/ studio-component-([^>]*?)>/gu)].map(([, given]) => given),
];

test('a piece a known component has not makes it wider, its old inputs stay and the new one is off by itself', () => {
  const css = '.cell { color: red; } .cell h3 { margin: 0; }';
  const first = splitComponentsOf({ html: pageOf(cell('One') + cell('Two')), css });
  const split = widenedOf(first, cell('Six', '<b class="mark">New</b>') + cell('Ten'), css);
  assert.deepEqual(shownOf(split), [
    [],
    [
      [
        'cell',
        1,
        [
          ['titel', 'text', undefined],
          ['text', 'text', undefined],
          ['mitmark', 'flag', false],
        ],
      ],
    ],
    ['cell titel="Six" text="Text Six" [mitmark]="true"', 'cell titel="Ten" text="Text Ten"'],
  ]);
  const [{ html, source, css: look }] = split.widened;
  assert.equal(html, '<h3>{{ titel() }}</h3>\n<p>{{ text() }}</p>\n@if (mitmark()) {\n  <b class="mark">New</b>\n}');
  assert.match(source, /mitmark = input\(false\)/u);
  assert.equal(look, first.components[0].css);
  const again = widenedOf({ components: split.widened }, cell('Six', '<b class="mark">Old</b>'), css);
  assert.deepEqual(again.widened[0].slots.at(-1), { name: 'mark', type: 'text', default: 'New' });
  assert.match(again.widened[0].source, /mark = input<string>\('New'\)/u);
});

test('what was the same in every place becomes an input with that as its default', () => {
  const place = (text, { label = 'Buy', state = '', more = '<em>Tax</em>' } = {}) =>
    `<li class="cell${state}"><h3 class="head${state}">${text}</h3><p>${text} it</p><button class="go" title="${label}">${label}</button>${more}</li>`;
  const first = splitComponentsOf({ html: pageOf(place('One') + place('Two')), css: '' });
  const split = widenedOf(first, place('Six', { label: 'Lend', state: ' is-on', more: '' }));
  const [components, [[, , slots]], [given]] = shownOf(split);
  assert.deepEqual(components, []);
  assert.deepEqual(slots.slice(2), [
    ['zustand', 'flag', false],
    ['hinweis', 'text', 'Buy'],
    ['mitzusatz', 'flag', true],
  ]);
  assert.equal(
    given,
    'cell aussehen="aussehen-2" [zustand]="true" head="Six" text="Six it" hinweis="Lend" [mitzusatz]="false"',
  );
  assert.match(split.widened[0].source, /mitzusatz = input<boolean>\(true\)/u);
  const back = widenedOf({ components: split.widened }, place('Ten'));
  assert.deepEqual(shownOf(back), [[], [], ['cell head="Ten" text="Ten it"']]);
});

test('a filled template writes the default of an input that the place does not give', () => {
  const place = (text, label, more) =>
    `<li class="cell"><h3>${text}</h3><p>${text} it</p><button class="go" title="${label}">${label}</button>${more}</li>`;
  const first = splitComponentsOf({ html: pageOf(place('One', 'Buy', '<em>Tax</em>').repeat(2)), css: '' });
  const [{ html, source }] = widenedOf(first, place('Six', 'Lend', '')).widened;
  assert.equal(
    filledTemplateOf(
      html,
      [
        ['titel', 'One'],
        ['text', 'One it'],
      ],
      source,
    ),
    '<h3>One</h3>\n<p>One it</p>\n<button class="go" title="Buy">Buy</button>\n<em>Tax</em>\n',
  );
  assert.equal(
    filledTemplateOf(
      html,
      [
        ['titel', 'Six'],
        ['text', 'Six it'],
        ['hinweis', 'Lend'],
        ['[mitzusatz]', 'false'],
      ],
      source,
    ),
    '<h3>Six</h3>\n<p>Six it</p>\n<button class="go" title="Lend">Lend</button>\n',
  );
});

test('a given value that only runs and a default that is no literal stay as written', () => {
  const html =
    '{{ a() }}{{ b() }}{{ c() }}{{ d() }}@if (a()) {<b>x</b>}@for (one of rows(); track one) {<i>{{ one.t }}</i>}';
  const source = `const own = 'x';
    export class Baustein {
      public readonly a = input<string>('A');
      public readonly b = input(own);
      public readonly c = input.required<string>();
      public readonly d = signal('D');
      public readonly rows = input<Record<string, unknown>[]>([{ t: 'one' }, { t: 'two' }]);
    }`;
  assert.equal(
    filledTemplateOf(html, [['[a]', 'sum()']], source),
    '{{ a() }}{{ b() }}{{ c() }}{{ d() }}@if (a()) {<b>x</b>}<i>one</i><i>two</i>',
  );
  assert.match(filledTemplateOf('@if (a()) {<b>x</b>}', [], source), /^<b>x<\/b>$/u);
});

test('rows, a component inside and an outer value keep their inputs in a wider component', () => {
  const list = (name, count, more = '') =>
    `<div class="box"><h3>${name}</h3><ul class="rows">${Array.from({ length: count }, (_, at) => `<li class="row"><b>${name}${at}</b><i>${at}</i></li>`).join('')}</ul>${more}</div>`;
  const first = splitComponentsOf({ html: pageOf(list('A', 2) + list('B', 4)), css: '' });
  const box = first.components.find(({ id }) => id === 'box');
  assert.ok(box.slots.some(({ type }) => type === 'rows'));
  const split = widenedOf(first, list('C', 3, '<p>{{ sum() }}</p>'));
  assert.deepEqual(split.components, []);
  assert.deepEqual(
    split.widened.map(({ id }) => id),
    ['box'],
  );
  assert.deepEqual(split.widened[0].slots.slice(0, box.slots.length), box.slots);
  assert.equal(split.widened[0].slots.length, box.slots.length + 2);
  assert.match(split.elements[0].html, /\]="sum\(\)"/u);
});

test('a section made later joins a known component exactly where a split at once does', () => {
  const old = cell('One') + cell('Two');
  const first = splitComponentsOf({ html: pageOf(old), css: '' });
  const other = (text) => `<li class="cell"><img src="${text}.png"><u>${text}</u><s>${text}</s><em>x</em></li>`;
  const bodies = {
    piece: cell('Six', '<i>x</i>') + cell('Ten', '<i>y</i>'),
    title: cell('Six').replace('<h3>', '<h3 title="x">'),
    outer: cell('Six', '<i>{{ sum() }}</i>'),
    other: other('a') + other('b'),
    bound: cell('Six').replace('<h3>', '<h3 [title]="a()">').replace('<p>', '<p title="x">'),
  };
  const joins = Object.entries(bodies).map(([name, body]) => {
    const later = widenedOf(first, body);
    const once = splitComponentsOf({ html: pageOf(old + body), css: '' });
    assert.equal(later.widened.length === 1, once.components.length === 1 && once.components[0].uses > 2, name);

    return later.widened.length;
  });
  assert.deepEqual(joins, [1, 1, 1, 0, 0]);
});

test('the css of the new piece comes with it, a rule that may change an existing place makes no wider component', () => {
  const css = '.cell { color: red; } .cell h3 { margin: 0; }';
  const first = splitComponentsOf({ html: pageOf(cell('One') + cell('Two')), css });
  const more = cell('Six', '<b class="mark">New</b>') + cell('Ten', '<b class="mark">Now</b>');
  const at = (rules) => widenedOf(first, more, `${css} ${rules}`);
  const wide = at('.mark { top: 0; } .cell .mark { left: 0; } @media (min-width: 9px) { .mark { top: 1px; } }');
  assert.deepEqual(wide.components, []);
  assert.ok(wide.widened[0].css.startsWith(first.components[0].css));
  assert.match(wide.widened[0].css, /\.mark \{ left: ?0/u);
  assert.match(wide.widened[0].css, /@media \(min-width: 9px\) \{ \.mark/u);
  for (const rules of [
    '.cell p { top: 0; }',
    '.cell { opacity: 0; }',
    'section > .cell { opacity: 0; }',
    '.cell > * { top: 0; }',
    '.cell:has(.mark) p { top: 0; }',
    '.cell:not(.no) p { top: 0; }',
  ]) {
    const split = at(rules);
    assert.deepEqual([split.components.length, split.widened.length], [1, 0], rules);
    assert.ok(
      split.refused.some(({ reason }) => reason.startsWith('not one with cell: the rule')),
      rules,
    );
  }
  assert.deepEqual(widenedOf(first, more, '.cell { color: red; }').widened, []);
});

test('a rule for a state that no place has yet makes no other look, one for a state a place has does', () => {
  const place = (text, state = '') => `<li class="cell"><h3 class="head${state}">${text}</h3><p>${text} it</p></li>`;
  const css = '.cell { color: red; }';
  const first = splitComponentsOf({ html: pageOf(place('One', ' is-on') + place('Two')), css });
  const widerWith = (known, state) =>
    widenedOf(
      { components: known },
      place('Six', ` ${state}`) + place('Ten', ' x').replace('</p>', '</p><i>!</i>'),
      `${css} .${state} { opacity: 0; }`,
    ).widened.length;
  assert.deepEqual(first.components[0].classes, ['is-on']);
  assert.equal(widerWith(first.components, 'is-off'), 1);
  assert.equal(widerWith(first.components, 'is-on'), 0);
  assert.equal(
    widerWith(
      first.components.map((one) => ({ ...one, classes: undefined })),
      'is-off',
    ),
    0,
  );
});

test('a state in a row counts as one that the component has', () => {
  const box = (name, state = '') =>
    `<div class="box"><h3>${name}</h3><ul>${['a', 'b', 'c'].map((one, at) => `<li class="row${at ? '' : state}">${name}${one}</li>`).join('')}</ul></div>`;
  const first = splitComponentsOf({
    html: pageOf(box('A', ' is-on') + box('B').replace(/<li[^>]*>Bc<.li>/u, '')),
    css: '',
  });
  assert.deepEqual(
    first.components.map(({ classes }) => classes),
    [['is-on']],
  );
});

const card = (name, text, tag = 'li') => `<${tag} class="${name}"><h3>${text}</h3><p>${text} it</p></${tag}>`;
const listOf = (name) => `<ul>${card(name, `${name} a`)}${card(name, `${name} b`)}</ul>`;
const sectionOf = (name, body) => `<section data-section="${name}">${body}</section>`;
const TWO = { html: sectionOf('one', listOf('tile')) + sectionOf('two', listOf('box')), css: '' };
const usesOf = ({ components }) => components.map(({ id, uses }) => [id, uses]);

const joinedOf = (page, ...same) => splitComponentsOf(page, { same });

test('components that an agent calls one thing become one, under the id of the first', () => {
  const css = '.tile { color: red; } .box { color: blue; } .box p { margin: 0; }';
  assert.deepEqual(usesOf(splitComponentsOf({ ...TWO, css })), [
    ['tile', 2],
    ['box', 2],
  ]);
  const split = joinedOf({ ...TWO, css }, ['components/box', 'components/tile']);
  assert.deepEqual(usesOf(split), [['box', 4]]);
  assert.deepEqual(split.unjoined, []);
  assert.equal(
    split.components[0].css,
    ':host(.box) { color: blue }\n:host(.box) p { margin: 0 }\n:host(.tile) { color: red }',
  );
  assert.match(split.elements[0].html, /<li studio-component-box titel="tile a" text="tile a it">/u);
  assert.deepEqual(hostLookOf(split.components[0].source).looks, [
    { classes: 'tile' },
    { word: 'aussehen-2', classes: 'box' },
  ]);
});

test('three in one entry, two entries that share a component, and the ids of all others stay', () => {
  const html = ['tile', 'box', 'pane'].map((name) => sectionOf(`in-${name}`, listOf(name))).join('');
  const more = `<ul>${`<li class="tile"><img src="a.png"><b>x</b><i>y</i><u>z</u></li>`.repeat(2)}</ul>`;
  const page = { html: html + sectionOf('more', more), css: '' };
  const three = joinedOf(page, ['components/box', 'components/tile', 'components/pane']);
  assert.deepEqual(usesOf(three).sort(), [
    ['box', 6],
    ['tile-2', 2],
  ]);
  const chain = joinedOf(page, ['components/tile', 'components/pane'], ['components/box', 'components/pane']);
  assert.deepEqual(usesOf(chain), usesOf(three));
});

test('an entry that names no two components of the split is left out alone', () => {
  const today = splitComponentsOf(TWO);
  const wrong = [
    ['components/tile', 'components/gone'],
    ['tile', 'box'],
    ['components/tile', 'components/tile'],
    ['components/tile', 4],
    'components/tile',
    [],
    null,
  ];
  const { joined, unjoined, ...split } = joinedOf(TWO, ...wrong);
  assert.deepEqual([joined, unjoined.length, split], [[], wrong.length, today]);
  const good = joinedOf(TWO, ...wrong, ['components/tile', 'components/box']);
  assert.deepEqual([usesOf(good), good.unjoined.length], [[['tile', 4]], wrong.length]);
  for (const same of [undefined, null, 'x', {}]) assert.deepEqual(splitComponentsOf(TWO, { same }), today);
});

test('components that cannot be one stay two: other tags, one in the other, too unlike, a rule from around', () => {
  const pair = ['components/tile', 'components/box'];
  const pageWith = (one, two, css = '') => ({ html: sectionOf('one', one) + sectionOf('two', two), css });
  const tags = pageWith(listOf('tile'), `<div>${card('box', 'a', 'div')}${card('box', 'b', 'div')}</div>`);
  const outer = (name) =>
    `<li class="tile"><h3>${name}</h3><ul>${card('box', 'a')}${card('box', 'b')}${card('box', 'c')}</ul></li>`;
  const inside = pageWith(`<ul>${outer('x')}${outer('y')}</ul>`, listOf('box'));
  const other = '<li class="box"><img src="a.png"><b>x</b><i>y</i></li>';
  const unlike = pageWith(listOf('tile'), `<ul>${other}${other}</ul>`);
  const around = pageWith(listOf('tile'), listOf('box'), '[data-section="two"] h3 { color: red; }');
  for (const [page, reason] of [
    [tags, 'they stand on different tags'],
    [inside, 'one holds the other'],
    [unlike, 'too little of them is the same'],
    [around, 'a rule of one would change the other'],
  ]) {
    const { joined, unjoined, ...split } = joinedOf(page, pair);
    assert.deepEqual([joined, unjoined, split], [[], [{ entry: pair, reason }], splitComponentsOf(page)]);
  }
});

test('components inside of two that become one can become one before them', () => {
  const block = (name, row, extra = '') =>
    `<div class="${name}"><h2>${name}</h2>${listOf(row).replaceAll('</li>', `${extra}</li>`)}</div>`;
  const page = {
    html:
      sectionOf('one', block('left', 'tile') + block('left', 'tile')) +
      sectionOf('two', block('right', 'box', '<i>Z</i>') + block('right', 'box', '<i>Z</i>')),
    css: '',
  };
  const split = joinedOf(page, ['components/left', 'components/right'], ['components/tile', 'components/box']);
  assert.deepEqual(split.unjoined, []);
  assert.equal(split.components.length, 2);
  assert.deepEqual(
    split.joined.map(({ id }) => id),
    ['tile', 'left'],
  );
});

test('places with different parts of one stylesheet join without a rule standing twice', () => {
  const sheets = ['b { x: 1 } c { x: 3 }', 'a { x: 0 } c { x: 3 } d { x: 4 }', 'a { x: 0 } b { x: 1 } d { x: 4 }'];
  assert.equal(joinedCssOf(sheets, { isOnce: true }), 'a { x: 0 }\nb { x: 1 }\nc { x: 3 }\nd { x: 4 }');
  const against = ['a { x: 1 } b { x: 2 }', 'b { x: 2 } a { x: 1 }'];
  assert.equal(joinedCssOf(against, { isOnce: true }), joinedCssOf(against));
});

test('the files of a split tell what an agent joined', () => {
  const { files, joined } = splitComponentFilesOf(TWO, { same: [['components/tile', 'components/box']] });
  assert.deepEqual(joined, [{ id: 'tile', of: ['components/tile', 'components/box'] }]);
  assert.ok(files['components/tile/tile.html'] && !files['components/box/box.html']);
  assert.ok(!('joined' in splitComponentFilesOf(TWO)));
});

const ofReason = ({ refused }) => refused.map(({ key, reason }) => `${key}: ${reason}`);
const good = (inner) =>
  `<article class="good"><studio-media kind="image" [asset]="one.bild" aspect="1:1"></studio-media><h3>{{ one.name }}</h3>${inner}</article>`;

test('a card in a loop inside an SDK element is a component, its picture and texts are inputs', () => {
  const split = splitComponentsOf({
    html: pageOf(
      `<h2>Goods</h2><et-scrollable>@for (one of goods(); track one.id) {${good('<p>{{ one.price }}</p>')}}</et-scrollable><p>End</p>`,
    ),
    css: '.good { color: red; }',
  });
  assert.deepEqual(ofReason(split), []);
  assert.equal(split.components[0].inputs.length, 3);
  assert.match(
    split.components[0].html,
    /^<studio-media kind="image" aspect="1:1" \[asset\]="\w+\(\)"><\/studio-media>\n<h3>\{\{ \w+\(\) \}\}<\/h3>/u,
  );
  assert.match(
    split.elements[0].html,
    /<et-scrollable>@for \(one of goods\(\); track one\.id\) \{<article studio-component-good [^>]*\[\w+\]="one\.bild"[^>]*><\/article>\}<\/et-scrollable>/u,
  );
});

test('slides written one by one in an SDK element are one component', () => {
  const slide = (name) => `<div class="slide"><h3>${name}</h3><p>Shift ${name}</p></div>`;
  const split = splitComponentsOf({
    html: pageOf(`<h2>Week</h2><et-scrollable>${slide('Mon')}${slide('Tue')}</et-scrollable><p>End</p>`),
    css: '',
  });
  assert.deepEqual(ofReason(split), []);
  assert.deepEqual(summaryOf(split), [['slide', 2, ['titel', 'text']]]);
});

test('a @switch inside a component keeps its cases, what it asks is an input, and a later page takes the component', () => {
  const order = (state) =>
    `<li class="order"><b>{{ one.nr }}</b>@switch (${state}) {@case ('new') {<i>New</i>} @case ('done') {<i>Done</i>} @default {<i>Open</i>}}</li>`;
  const html = pageOf(`<h2>Orders</h2><ul>@for (one of orders(); track one.nr) {${order('one.state')}}</ul><p>End</p>`);
  const split = splitComponentsOf({ html, css: '' });
  assert.deepEqual(ofReason(split), []);
  assert.match(
    split.components[0].html,
    /@switch \(state\(\)\) \{\n\s+@case \('new'\) \{\n\s+<i>New<\/i>\n\s+\}\n\s+@case \('done'\) \{\n\s+<i>Done<\/i>\n\s+\}\n\s+@default \{\n\s+<i>Open<\/i>\n\s+\}\n\}$/u,
  );
  const later = splitComponentsOf({ html, css: '' }, { known: split.components, taken: ['list'] });
  assert.deepEqual(later.reused, [{ id: 'order', uses: 1 }]);
});

test('two pictures bound to bare names are two values of one input', () => {
  const tile = (name) =>
    `<li class="tile"><studio-media kind="image" [asset]="${name}" aspect="1:1"></studio-media><b>A</b><i>x</i></li>`;
  const [{ html }] = splitComponentsOf({ html: pageOf(tile('first') + tile('second')), css: '' }).elements;
  assert.match(html, /="first".*="second"/u);
});

test('an expression that reads a #ref of the component stays in it, what it reads from outside becomes an input', () => {
  const part = (test) =>
    pageOf(
      `<h2>Parts</h2><input #q />@for (one of parts(); track one.nr) {<div class="part"><p [class.off]="${test}">{{ one.nr }}</p><b #word>{{ one.name }}</b></div>}<p>End</p>`,
    );
  const own = splitComponentsOf({ html: part('!word.textContent'), css: '' });
  assert.match(own.components[0].html, /\[class\.off\]="!word\.textContent"/u);
  const cast = splitComponentsOf({ html: part('!$any(word).textContent.includes(q.value.trim())'), css: '' });
  assert.match(cast.components[0].html, /="!\$any\(word\)\.textContent\.includes\(trim\(\)\)"/u);
  const page = part('word.textContent !== q.value && !(names() | sorted).includes(word.id)');
  const mixed = splitComponentsOf({ html: page, css: '' });
  const [{ html }] = mixed.components;
  assert.match(
    html,
    /\[class\.off\]="word\.textContent !== valuewert\(\) && !\(names\(\) \| sorted\)\.includes\(word\.id\)"/u,
  );
  assert.match(mixed.elements[0].html, /\[valuewert\]="q\.value" \[names\]="names\(\)"/u);
  const known = mixed.components.map((one) => ({ ...one, key: undefined }));
  const later = splitComponentsOf({ html: page.replaceAll('q.value', 'text()'), css: '' }, { known });
  assert.deepEqual([later.reused, later.components], [[{ id: 'part', uses: 1 }], []]);
  assert.match(later.elements[0].html, /\[valuewert\]="text\(\)"/u);
});

test('a card in the rows of an SDK template is a component, in every form of the template', () => {
  const card = '<article class="cell"><h3>{{ one.title }}</h3><p>{{ one.place }}</p></article>';
  for (const [html, ending] of [
    [`<et-carousel><ng-template [etCarouselSlide]="all()" let-one>${card}</ng-template></et-carousel>`, 'let-one>'],
    [
      `<et-carousel><ng-template [etCarouselSlide]="all()" let-one="slide">${card}</ng-template></et-carousel>`,
      'let-one="slide">',
    ],
    [
      `<et-select><ng-template [options]="all()" etSelectOptionTemplate let-one>${card}</ng-template></et-select>`,
      'let-one>',
    ],
    [`<et-carousel><li *etCarouselSlide="all(); let one">${card}</li></et-carousel>`, 'let one">'],
  ]) {
    const split = splitComponentsOf({ html: pageOf(html), css: '.cell { color: red; }' });
    assert.deepEqual(
      split.components.map(({ id, uses }) => [id, uses]),
      [['cell', 1]],
      html,
    );
    assert.ok(split.elements[0].html.includes(`${ending}<article studio-component-cell`), split.elements[0].html);
    assert.match(split.elements[0].html, /="one\.title" .*="one\.place"/u);
  }
});

const menuOf = (entries, trigger = '<button et-button etMenuTrigger type="button">Mehr</button>') =>
  `<div etMenu>${trigger}<ng-template etMenuSurface><et-menu>${entries}</et-menu></ng-template></div>`;

test('a repeated card with a menu is one component, the menu inside it, its texts and its data inputs', () => {
  const item = (text) => `<button et-menu-item type="button">${text}</button>`;
  const fixed = splitComponentsOf({
    html: pageOf(['One', 'Two'].map((title) => cell(title, menuOf(item(`${title} ändern`) + item('Weg')))).join('')),
    css: '',
  });
  assert.deepEqual([summaryOf(fixed), fixed.refused], [[['cell', 2, ['titel', 'text', 'text2']]], []]);
  assert.match(
    fixed.components[0].html,
    /<ng-template etMenuSurface>\s+<et-menu>\s+<button et-menu-item type="button">\{\{ text2\(\) \}\}<\/button>\s+<button et-menu-item type="button">Weg<\/button>\s+<\/et-menu>\s+<\/ng-template>\s+<\/div>$/u,
  );

  const rows = `@for (one of row.steps; track one) {${item('{{ one }}')}}`;
  const looped = splitComponentsOf({
    html: pageOf(`@for (row of all; track row.id) {${cell('{{ row.title }}', menuOf(rows))}}`),
    css: '',
  });
  assert.deepEqual([summaryOf(looped), looped.refused], [[['cell', 1, ['titel', 'steps']]], []]);
  assert.match(looped.components[0].html, /<et-menu>\n\s+@for \(one of steps\(\); track one\)/u);
});

test('the names a template gives out stay inside the component, what it reads from outside is an input', () => {
  const slides = (list) =>
    `<et-carousel><ng-template [etCarouselSlide]="${list}" let-one><p>{{ one }}</p><i>x</i></ng-template></et-carousel>`;
  const split = splitComponentsOf({
    html: pageOf(cell('One', slides('left')) + cell('Two', slides('right'))),
    css: '',
  });
  assert.deepEqual([summaryOf(split), split.refused], [[['cell', 2, ['titel', 'text', 'etcarouselslide']]], []]);
  assert.match(
    split.components[0].html,
    /<ng-template \[etCarouselSlide\]="etcarouselslide\(\)" let-one>\s+<p>\{\{ one \}\}<\/p>/u,
  );
  assert.match(split.elements[0].html, /\[etcarouselslide\]="right"/u);
});

test('an SDK input that differs is an input of the component, a place without it passes the default', () => {
  const button = (inputs) => `<button et-button type="button"${inputs}>Los</button>`;
  const cardsOf = (...all) => pageOf(all.map((inputs, index) => cell(`N${index}`, button(inputs))).join(''));
  const split = splitComponentsOf({
    html: cardsOf(' variant="tonal"', ' variant="outline" disabled', '', ` [variant]="kind"`),
    css: '',
  });
  assert.deepEqual(
    [summaryOf(split), split.refused],
    [[['cell', 4, ['titel', 'text', 'variant', 'disabledwert']]], []],
  );
  assert.match(
    split.components[0].html,
    /<button et-button type="button" \[variant\]="variant\(\)" \[disabled\]="disabledwert\(\)">/u,
  );
  const [one, two, three, four] = split.elements[0].html.match(/<li [^>]*>/gu);
  assert.match(one, / variant="tonal" \[disabledwert\]="false"/u);
  assert.match(two, / variant="outline" disabledwert=""/u);
  assert.match(three, / variant="filled" \[disabledwert\]="false"/u);
  assert.match(four, / \[variant\]="kind"/u);

  const unset = splitComponentsOf({
    html: cardsOf(' color="accent" [pressed]="true"', ''),
    css: '',
  });
  assert.deepEqual(unset.refused, []);
  const [set, without] = unset.elements[0].html.match(/<li [^>]*>/gu);
  assert.match(set, / colorwert="accent" \[pressed\]="true"/u);
  assert.match(without, / \[colorwert\]="undefined" \[pressed\]="undefined"/u);

  const known = split.components;
  const later = splitComponentsOf({ html: cardsOf('', ' variant="tonal"'), css: '' }, { known });
  assert.deepEqual([later.reused, later.components], [[{ id: 'cell', uses: 2 }], []]);
  const plain = splitComponentsOf({ html: cardsOf('', ''), css: '' }).components;
  const { widened } = splitComponentsOf({ html: cardsOf(' variant="tonal"', ''), css: '' }, { known: plain });
  assert.deepEqual(
    widened.map(({ id, slots }) => [id, slots.at(-1)]),
    [['cell', { name: 'variant', type: 'value', default: 'filled', options: ['filled', 'tonal'] }]],
  );
});

const handlersOf = (html, name = 'click') =>
  [...html.matchAll(new RegExp(`\\(${name}\\)="([^"]*)"`, 'gu'))].map(([, handler]) => handler);

/** Rows with a list of their own: `handler` stands in the list and reads names of both sides. */
const FORMS = [
  ['a write', 'row.by = one', 'one', 'row.by = $event'],
  ['several writes', "row.by = one.name; row.state = 'C'", 'one', "row.by = $event.name; row.state = 'C'"],
  ['a key', 'row.steps[one.id] = $event', '{ one, event: $event }', 'row.steps[$event.one.id] = $event.event'],
  ['a signal', 'chosen.set(chosen() === one ? null : one)', 'one', 'chosen.set(chosen() === $event ? null : $event)'],
  ['a condition', 'one.free ? (row.by = one) : ask(row)', 'one', '$event.free ? (row.by = $event) : ask(row)'],
  ['a method', 'save(); choose(one, row)', 'one', 'save(); choose($event, row)'],
  ['a field of the page', 'last = one.id', 'one', 'last = $event.id'],
  ['an arrow function', 'chosen.update((old) => old + one.id)', 'one', 'chosen.update((old) => old + $event.id)'],
  [
    'its own parameter',
    'chosen.update((one) => one + row.id + $index)',
    '$index',
    'chosen.update((one) => one + row.id + $event)',
  ],
  ['a shorthand', 'row.last = { one, $index: 1 }', 'one', 'row.last = { one: $event, $index: 1 }'],
  ['a template text', 'row.by = `${one.name}!`', 'one', 'row.by = `${$event.name}!`'],
  ['a place in the list', 'row.at = $index', '$index', 'row.at = $event'],
  ['an element', "row.note = field.value; field.value = ''", 'field', "row.note = $event.value; $event.value = ''"],
  [
    'an element and the list',
    'row.note = field.value + one',
    '{ field, one }',
    'row.note = $event.field.value + $event.one',
  ],
  [
    'a DOM event',
    '$event.stopPropagation(); row.by = one',
    '{ event: $event, one }',
    '$event.event.stopPropagation(); row.by = $event.one',
  ],
];
const formOf = (handler, row) =>
  `<li class="${row}"><h3>{{ ${row}.title }}</h3>@for (one of people(); track $index) {<input #field /><button type="button" (click)="${handler}">{{ one }}</button>}</li>`;

for (const [row, rows] of [
  ['order', 'orders'],
  ['member', 'members'],
])
  test(`a handler in a component sends its own names and the page writes the ${row}`, () => {
    for (const [form, written, sent, around] of FORMS) {
      const ofRow = (text) => text.replaceAll(/\brow\b/gu, row);
      const html = pageOf(`@for (${row} of ${rows}(); track ${row}.id) {${formOf(ofRow(written), row)}}`);
      const { components, elements, refused } = splitComponentsOf({ html, css: '' });
      assert.deepEqual(refused, [], form);
      assert.deepEqual(handlersOf(components.at(-1).html), [`beiclick.emit(${sent})`], form);
      assert.deepEqual(handlersOf(elements[0].html, 'beiclick'), [ofRow(around)], form);
    }
  });

test('places whose handlers differ share the output, also with a known component', () => {
  const page = (...handlers) => pageOf(handlers.map((handler) => formOf(handler, 'order')).join(''));
  const first = splitComponentsOf({ html: page('a.by = one', "b.by = one; b.state = 'B'"), css: '' });
  assert.deepEqual(handlersOf(first.components[0].html), ['beiclick.emit(one)']);
  assert.deepEqual(handlersOf(first.elements[0].html, 'beiclick'), ['a.by = $event', "b.by = $event; b.state = 'B'"]);
  const known = first.components.map((one) => ({ ...one, key: undefined }));
  const later = splitComponentsOf({ html: page('last = one.id', 'save()'), css: '' }, { known });
  assert.deepEqual([later.reused, later.components], [[{ id: 'order', uses: 2 }], []]);
  assert.deepEqual(handlersOf(later.elements[0].html, 'beiclick'), ['last = $event.id', 'save()']);
  const other = splitComponentsOf({ html: page('c.at = $index', 'd.at = $index'), css: '' }, { known });
  assert.deepEqual(other.reused, []);
});

test('a component inside a component passes on what mixes the names of both sides', () => {
  const player = `<li class="player"><b [title]="player.name + team.name">{{ player.name }}</b><button type="button" (click)="player.team = team.id">In</button></li>`;
  const team = `<div class="team"><h2>{{ team.name }}</h2><ul>@for (player of players(); track player.id) {${player}}</ul></div>`;
  const { components, refused } = splitComponentsOf({
    html: pageOf(`@for (team of teams(); track team.id) {${team}}`),
    css: '',
  });
  assert.deepEqual([components.map(({ id }) => id), refused], [['player', 'team'], []]);
  assert.match(
    components[1].html,
    /\[bezeichnung\]="player\.name \+ bezeichnung2\(\)"\s+\[bezeichnung2\]="player\.name"\s+\(beiclick\)="beiclick\.emit\(player\)"/u,
  );
});

test('a component without a name of the agent has none until the names turn, after a final split too', () => {
  const split = (body, options) =>
    splitComponentsOf({ html: pageOf(body), css: '' }, options).components.map(({ name }) => name);
  const namesOf = (body) => [...split(body), ...split(body, { isFinal: true })];
  const pair = (tag, inner) =>
    `<${tag} class="m-0 flex">${inner('Drehen')}</${tag}><${tag} class="m-0 flex">${inner('Brennen')}</${tag}>`;
  assert.deepEqual(namesOf(pair('li', (word) => `<h3>${word}</h3><p>${word} am Montag</p>`)), ['Baustein', 'Baustein']);
  assert.deepEqual(namesOf(pair('div', (word) => `<b>1</b><i>${word}</i><u>x</u>`)), ['Baustein', 'Baustein']);
  assert.deepEqual(
    namesOf(pair('div', (word) => `<img src="a.png" alt="${word} im Hof"><b>{{ one.a }}</b><i>{{ one.b }}</i>`)),
    ['Baustein', 'Baustein'],
  );
  assert.deepEqual(namesOf(pair('div', (word) => `<b>ab {{ one.a }}</b><i>${word}</i><u>x</u>`)), [
    'Baustein',
    'Baustein',
  ]);
});

test('a mark that is only an HTML tag places a component without a name', () => {
  const card = (mark, word) =>
    `<div class="m-0" data-component="${mark}"><h3>${word}</h3><p>${word} am Montag</p></div>`;
  const namesOf = (mark) =>
    splitComponentsOf({ html: pageOf(card(mark, 'Drehen')), css: '' }).components.map(({ name }) => name);
  assert.deepEqual(namesOf('div'), ['Baustein']);
  assert.deepEqual(namesOf('Div'), ['Baustein']);
  assert.deepEqual(namesOf('Kurs'), ['Kurs']);
});

test('no class names a component; a final split gives no id of one either', async () => {
  const split = async (classes, css, options) => {
    const row = `<p class="${classes}"><span>{{ one.a }}</span><span>{{ one.b }}</span><span>{{ one.c }}</span></p>`;
    const page = await tailwindPageOf('/nowhere', { html: pageOf(row + row), css, source: '' });

    return splitComponentsOf(page, options).components.map(({ id, name }) => [id, name]);
  };
  assert.deepEqual(await split('m-0 flex', '', { isFinal: true }), [['baustein', 'Baustein']]);
  assert.deepEqual(await split('m-0 flex', ''), [['p', 'Baustein']]);
  assert.deepEqual(await split('m-0 zeile', '', { isFinal: true }), [['baustein', 'Baustein']]);
  assert.deepEqual(await split('m-0 flex', '.flex span { color: red; }', { isFinal: true }), [
    ['baustein', 'Baustein'],
  ]);
});

test('a component without a name takes a number that no id and no shown name of the product has', () => {
  const html = pageOf(`${cell('One')}${cell('Two')}`);
  const options = { taken: ['karte', 'baustein-3'], takenNames: ['Baustein', 'Baustein 2', 'Karte'], isFinal: true };
  const { components } = splitComponentsOf({ html, css: '' }, options);
  assert.deepEqual(
    components.map(({ id, name }) => [id, name]),
    [['baustein-4', 'Baustein 4']],
  );
});

const house =
  '<svg viewBox="0 0 8 8" role="img" aria-label="Haus am Weg"><path d="M0 4 4 0 8 4"/><rect y="4" width="8" height="4"/></svg>';
const tree = '<svg viewBox="0 0 6 9" role="img" aria-label="Baum"><circle cx="3" cy="3" r="3"/></svg>';
const wave =
  '<svg viewBox="0 0 9 3" aria-hidden="true"><path d="M0 1q3 3 9 0"/><path d="M0 2q3 3 9 0"/><path d="M0 3h9"/></svg>';
const drawn = (title, drawing) => `<li class="cell">${drawing}<h3>${title}</h3><p>Text ${title}</p></li>`;
const geometryIn = (text) => / (?:d|cx|viewBox|\[attr\.[\w]+\])=|\bd: '/u.test(text);

test('blocks built alike choose a whole drawing, none of its shapes becomes an input', () => {
  const html = pageOf(
    `<h2>A</h2><ul>${drawn('One', house)}${drawn('Two', tree)}${drawn('Three', wave)}${drawn('Four', tree)}</ul><p>End</p>`,
  );
  const split = splitComponentsOf({ html, css: '' });
  assert.deepEqual(summaryOf(split), [['cell', 4, ['zeichnung', 'titel', 'text']]]);
  const { html: markup } = split.components[0];
  assert.match(
    markup,
    /^@switch \(zeichnung\(\)\) \{\n {2}@case \('haus-am-weg'\) \{\n {4}<svg viewBox="0 0 8 8" role="img" aria-label="Haus am Weg">\n {6}<path d="M0 4 4 0 8 4">/u,
  );
  assert.match(
    markup,
    /@case \('baum'\) \{\n {4}<svg [^@]*\n {2}\}\n {2}@case \('zeichnung-3'\) \{\n {4}<svg viewBox="0 0 9 3"/u,
  );
  assert.equal(markup.match(/<svg/gu).length, 3);
  assert.match(split.elements[0].html, /zeichnung="baum" titel="Four"/u);
  assert.equal(geometryIn(split.elements[0].html), false);
  const later = splitComponentsOf({ html, css: '' }, { known: split.components, taken: ['list'] });
  assert.deepEqual(later.reused, [{ id: 'cell', uses: 4 }]);
});

test('rows inside a component choose a whole drawing', () => {
  const box = (title, cells) => `<div class="box"><h2>${title}</h2><ul class="row">${cells.join('')}</ul></div>`;
  const row = (drawing) => `<li>${drawing}</li>`;
  const split = splitComponentsOf({
    html: pageOf(box('A', [row(house), row(tree)]) + box('B', [row(tree), row(wave), row(house)])),
    css: '',
  });
  assert.match(split.elements[0].html, /\[eintraege\]="\[\{ zeichnung: 'haus-am-weg' \}, \{ zeichnung: 'baum' \}\]"/u);
  assert.equal(geometryIn(split.elements[0].html), false);
});

test('a known component takes a drawing it does not have as one more choice', () => {
  const first = splitComponentsOf({
    html: pageOf(`<ul>${drawn('One', house)}${drawn('Two', tree)}</ul><p>End</p>`),
    css: '',
  });
  const next = splitComponentsOf(
    { html: pageOf(`<ul>${drawn('Six', wave)}${drawn('Ten', tree)}</ul><p>End</p>`), css: '' },
    { known: first.components, taken: ['list'] },
  );
  assert.deepEqual(
    next.components.filter(({ id }) => id !== 'cell'),
    [],
  );
  assert.match(
    next.elements[0].html,
    /studio-component-cell zeichnung="zeichnung-3" titel="Six".*zeichnung="baum" titel="Ten"/u,
  );
  assert.match(JSON.stringify(next), /@case \('haus-am-weg'\).*@case \('baum'\).*@case \('zeichnung-3'\)/u);
});

test('a drawing that data chooses stays a binding, or the place keeps its own markup', async () => {
  const page = new URL('./fixtures/split-pages/tischlerei/pages/start/layouts-round-1/seite.html', import.meta.url);
  const whole = await readFile(page, 'utf8');
  const bySwitch = (value) => `@switch (${value}) { @case ('kueche') { ${house} } @case ('moebel') { ${tree} } }`;
  const byIf = (value) => `@if (${value} === 'kueche') { ${house} } @else { ${tree} }`;
  const splitOf = (...places) =>
    splitComponentsOf({ html: `${whole}${pageOf(`<ul>${places.join('')}</ul><p>End</p>`)}`, css: '' });
  const listOf = ({ elements }) => elements.find(({ id }) => id === 'list').html;
  const cellIn = ({ components }) => components.find(({ id }) => id === 'cell');

  const first = splitOf(drawn('One', bySwitch('leistung()')), drawn('Two', tree));
  assert.match(listOf(first), /\[zeichnung\]="leistung\(\)" titel="One".* zeichnung="moebel" titel="Two"/u);
  const last = splitOf(drawn('One', tree), drawn('Two', bySwitch('leistung()')));
  assert.equal(cellIn(last), undefined);
  assert.match(listOf(last), /@switch \(leistung\(\)\)/u);
  for (const places of [
    [drawn('One', byIf('leistung()')), drawn('Two', tree)],
    [drawn('One', tree), drawn('Two', byIf('leistung()'))],
  ])
    assert.match(listOf(splitOf(...places)), /\[bedingung\]="leistung\(\) === 'kueche'"/u);

  const rows = (drawing) => `<li class="cell"><h3>A</h3>@for (one of werke; track one) { <b>${drawing}</b> }</li>`;
  const inner = splitOf(rows(bySwitch('one.art')), rows(tree));
  assert.equal(cellIn(inner), undefined);
  assert.match(listOf(inner), /@switch \(one\.art\)/u);
});

test('one drawing with values of the page keeps them as inputs, its label too', () => {
  const bar = (title, value) =>
    drawn(
      title,
      `<svg viewBox="0 0 9 1" role="img" aria-label="${title}"><rect [attr.width]="${value}" height="1"/></svg>`,
    );
  const split = splitComponentsOf({
    html: pageOf(`<ul>${bar('One', 'first()')}${bar('Two', 'second()')}</ul><p>End</p>`),
    css: '',
  });
  assert.doesNotMatch(split.components[0].html, /@switch/u);
  assert.match(split.elements[0].html, /="first\(\)".*="second\(\)"/u);
});

const SDK_LOOKS = [
  {
    name: 'a shop, a colour in one place',
    page: `<ul>${['Oak', 'Ash', 'Elm']
      .map(
        (title, index) =>
          `<li class="offer"><h3>${title}</h3><p>Solid wood</p><div class="${index === 1 ? 'price sale' : 'price'}"${index === 1 ? ' etProvideColor="accent"' : ''}><b>${index + 4} €</b><i>net</i></div></li>`,
      )
      .join('')}</ul>`,
    given: 'etProvideColor="accent"',
  },
  {
    name: 'a tool, surfaces and colours in rows',
    page: ['North', 'South']
      .map(
        (title, index) =>
          `<article class="shift"><h3>${title}</h3><div class="lanes"><div class="lane"><b>early</b><i>6</i></div><div class="lane" ${index ? 'etProvideSurface="raised"' : 'etProvideColor="danger"'}><b>late</b><i>14</i></div><div class="lane"><b>night</b><i>22</i></div></div></article>`,
      )
      .join(''),
    given: 'etProvideColor="danger"',
  },
];

for (const { name, page, given } of SDK_LOOKS)
  test(`an SDK directive that only some places have stays a directive: ${name}`, () => {
    const split = splitComponentsOf({ html: pageOf(`${page}<p>End</p>`), css: '' });
    assert.equal(split.components.length > 0, true);
    const all = [...split.components, ...split.elements].map(({ html }) => html).join('\n');
    assert.doesNotMatch(all, /attr\.et/u);
    const [directive, value] = given.split('=');
    assert.ok(all.includes(given) || (all.includes(`[${directive}]=`) && all.includes(value)), all);
  });
