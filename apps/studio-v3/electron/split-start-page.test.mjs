import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitComponentFilesOf } from './split-components.mjs';
import { finishedSplitOf, splitOf } from './split-start-page.mjs';

const card = (name, text) => `<li class="${name}"><h3>${text}</h3><p>${text} it</p></li>`;
const sectionOf = (name, body) => `<section data-section="${name}" data-name="${name}">${body}</section>`;
const listOf = (name) => `<ul>${card(name, `${name} a`)}${card(name, `${name} b`)}</ul>`;
const PAGE = {
  html: sectionOf('one', listOf('tile')) + sectionOf('two', listOf('box')),
  css: '.tile { color: red; } .box { color: blue; }',
};
const PAIR = ['components/tile', 'components/box'];
const idsOf = ({ components }) => components.map(({ id }) => id);

test('the split of a page is complete before anything answers', () => {
  const split = splitOf(PAGE);
  const { files } = splitComponentFilesOf(PAGE);
  for (const [path, text] of Object.entries(files)) assert.equal(split.files[path], text);
  assert.deepEqual(
    Object.keys(split.files).filter((path) => !(path in files)),
    ['components/tile/tile.split.json', 'components/box/box.split.json'],
  );
  assert.deepEqual(split.elements, [
    { id: 'one', name: 'one' },
    { id: 'two', name: 'two' },
  ]);
  assert.deepEqual(split.components[0], { id: 'tile', name: 'Baustein', uses: 2, inputs: ['titel', 'text'] });
  assert.ok(split.prompt.includes('## components/tile\n'));
  assert.equal(splitOf({ html: '<p>x</p>', css: '' }).prompt, null);
});

const marked = (html, name) => html.replaceAll('<li', `<li data-component="${name}"`);

test('a component the agent marked keeps its name and stays alone, whatever the names turn says, its inputs get names', () => {
  const split = splitOf({
    ...PAGE,
    html: sectionOf('one', marked(listOf('tile'), 'Weg')) + sectionOf('two', listOf('box')),
  });
  assert.match(split.prompt, /## components\/weg\nName now: Weg \(stands\)\.[^\n]+\n- titel: "tile a"\n/u);
  assert.ok(split.prompt.includes('## components/box\n'));
  const { components, joined, renamed, skipped, unjoined } = finishedSplitOf(split, {
    names: { 'components/weg': 'Pfad', 'components/weg.titel': 'Ziel', 'components/box': 'Kiste' },
    same: [['components/weg', 'components/box']],
  });
  assert.deepEqual(
    components.map(({ name, uses }) => [name, uses]),
    [
      ['Weg', 2],
      ['Kiste', 2],
    ],
  );
  assert.deepEqual([joined, renamed], [[], { 'components/box': 'kiste', 'components/weg.titel': 'ziel' }]);
  assert.deepEqual(
    skipped.map(({ key }) => key),
    ['components/weg'],
  );
  assert.equal(unjoined.length, 1);
});

test('a page whose components are all marked asks for the names of their inputs, without inputs for none', () => {
  const html = sectionOf('one', marked(listOf('tile'), 'Weg')) + sectionOf('two', marked(listOf('box'), 'Kiste'));
  assert.match(splitOf({ ...PAGE, html }).prompt, /## components\/weg\n[\s\S]+## components\/kiste\n/u);
  const plain = sectionOf('one', `<ul>${marked(card('tile', 'x').repeat(2), 'Weg')}</ul>`);
  assert.equal(splitOf({ html: plain, css: '' }).prompt, null);
});

test('no mark is left in the files of a split, however it is written and where it is refused', () => {
  const html = `<section data-section="one" data-name="One" data-component="Liste">${marked(listOf('tile'), 'Weg')}<b #a data-component='Wort'>x</b><i #b data-component = "Feld">y</i><u #c data-component=Zahl>z</u></section>`;
  const split = splitOf({ html, css: '' });
  for (const files of [split.files, finishedSplitOf(split, null).files])
    assert.doesNotMatch(JSON.stringify(files), /data-component/u);
  assert.match(split.files['elements/one/one.html'], /<b #a>x<\/b><i #b>y<\/i><u #c>z<\/u>$/u);
});

test('without a good answer only the ids from a class go', () => {
  const split = splitOf(PAGE);
  for (const answer of [
    undefined,
    null,
    'text',
    7,
    [],
    {},
    { names: null, same: 'x' },
    { names: [], same: [] },
    { names: { 'components/gone': 'Name', 'components/tile': 4 }, same: [null, 3, ['components/tile'], [[]]] },
  ]) {
    const { renamed, joined, elements, components } = finishedSplitOf(split, answer);
    assert.deepEqual([renamed['components/tile'], joined], ['baustein', []], JSON.stringify(answer));
    assert.deepEqual(elements, split.elements);
    assert.deepEqual(
      components.map(({ id, inputs }) => [id, inputs]),
      split.components.map(({ name, inputs }) => [name.toLowerCase().replace(' ', '-'), inputs]),
    );
  }
});

test('components are joined first, then named, also by the key of one that was joined away', () => {
  const split = splitOf(PAGE);
  const own = finishedSplitOf(split, {
    names: { 'components/box': 'Kiste', 'components/tile': 'Angebot', 'elements/one': 'Auswahl' },
    same: [PAIR],
  });
  assert.deepEqual(idsOf(own), ['angebot']);
  assert.equal(own.components[0].uses, 4);
  assert.deepEqual(own.skipped, [{ key: 'components/box', reason: 'what it was joined with has a name' }]);
  assert.deepEqual(own.renamed, {
    'elements/one': 'auswahl',
    'components/tile': 'angebot',
    'components/box': 'angebot',
  });
  const away = finishedSplitOf(split, { names: { 'components/box': 'Kiste', 'components/tile': ' ' }, same: [PAIR] });
  assert.deepEqual(idsOf(away), ['kiste']);
  assert.deepEqual(away.skipped, [{ key: 'components/tile', reason: 'what it was joined with has a name' }]);
});

test('an entry that cannot be one leaves its components and the names of both', () => {
  const page = { ...PAGE, css: '[data-section="two"] h3 { color: red; }' };
  const result = finishedSplitOf(splitOf(page), {
    names: { 'components/tile': 'Angebot', 'components/box': 'Kiste' },
    same: [PAIR],
  });
  assert.deepEqual(idsOf(result), ['angebot', 'kiste']);
  assert.deepEqual(result.unjoined, [{ entry: PAIR, reason: 'a rule of one would change the other' }]);
});

test('an input keeps its name through a join that calls it something else, or its name is left out; a number becomes a letter', () => {
  const rich = (name, title, text) =>
    `<li class="${name}"><h3 class="${name}-kopf">${title}</h3><p class="${name}-inhalt">${text}</p></li>`;
  const list = (name) => `<ul>${rich(name, `${name} a`, 'One')}${rich(name, `${name} b`, 'Two')}</ul>`;
  const split = splitOf({ html: sectionOf('one', list('tile')) + sectionOf('two', list('box')), css: '' });
  const inputsOf = (id) => split.components.find((one) => one.id === id).inputs;
  const [title, text] = inputsOf('box');
  const { files, components, renamed, skipped } = finishedSplitOf(split, {
    names: {
      [`components/box.${title}`]: 'Überschrift',
      [`components/box.${text}`]: 'Menge',
      'components/box.gone': 'Weg',
    },
    same: [PAIR],
  });
  assert.deepEqual(components[0].inputs, ['aussehen', 'zustand', 'ueberschrift', 'menge']);
  assert.match(files['elements/two/two.html'], /ueberschrift="box a"[^>]* menge="One"/u);
  assert.equal(renamed[`components/tile.${inputsOf('tile')[0]}`], 'ueberschrift');
  assert.deepEqual(skipped, [{ key: 'components/box.gone', reason: 'the joined component has no such input' }]);

  const equal = `<ul>${rich('box', 'Same', 'Same')}${rich('box', 'Other', 'Other')}</ul>`;
  const twice = splitOf({ html: sectionOf('one', list('tile')) + sectionOf('two', equal), css: '' });
  const result = finishedSplitOf(twice, { names: { 'components/box.titel': 'Wort' }, same: [PAIR] });
  assert.equal(result.joined.length, 1);
  assert.ok(!result.components[0].inputs.includes('wort'), result.components[0].inputs);
});

test('the names turn gives a class state its name in the template and at every use', () => {
  const place = (word, state) =>
    `<li class="part"><h3 class="a ${state}">${word}</h3><p class="b ${state}">=${word}</p></li>`;
  const split = splitOf({ html: sectionOf('one', place('A', 'x') + place('B', 'y')), css: '' });
  const result = finishedSplitOf(split, { names: { 'components/part.zustand': 'Betont' } });
  assert.ok(result.components[0].inputs.includes('betont'));
  const markup = result.files['components/baustein/baustein.html'];
  assert.equal(markup.match(/\bbetont\(\)/gu)?.length, 2);
  assert.match(result.files['elements/one/one.html'], /\[betont\]="false".*\[betont\]="true"/u);
});
