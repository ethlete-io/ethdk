import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { deeperPlacesOf } from '../src/app/explorer-tree.ts';
import {
  openedRowsOf,
  outlineRowsOf,
  outlineUnionOf,
  outlineWayTo,
  withUndrawnImages,
} from '../src/app/page-outline.ts';
import { quietBrowser } from './headless-electron.mjs';

const source = stripTypeScriptTypes(
  readFileSync(new URL('../src/canvas/page-outline-dom.ts', import.meta.url), 'utf8'),
).replaceAll('export const', 'const');
let browser;
let page;

before(async () => {
  browser = await chromium.launch(quietBrowser);
  page = await browser.newPage();
});
after(() => browser?.close());

const outlineOf = async (html, name = '') => {
  await page.setContent(`<style>.gone{display:none}.big{font-size:30px}</style><section>${html}</section>`);

  return page.evaluate(
    `(() => { ${source}; return outlineOf(document.querySelector('section'), ${JSON.stringify(name)}); })()`,
  );
};

const drawnOf = (entries) => entries.map(({ name, children }) => (children ? [name, drawnOf(children)] : name));

const CARDS = ['Alma', 'Bruno', 'Cleo'];
const rowsOf = (tag, texts) =>
  texts.map((text) => `<${tag} class="k"><h3 class="big">${text}</h3><p>Seit ${text}</p></${tag}>`).join('');

test('equal rows stand each with their own words, the layout around them does not', async () => {
  const found = await outlineOf(
    `<div><h2 class="big">Leute</h2><div class="g">${rowsOf('article', CARDS)}</div></div>`,
  );
  assert.deepEqual(drawnOf(found), ['Leute', ...CARDS.map((name) => [name, [name, `Seit ${name}`]])]);
});

test('a column keeps its own rows', async () => {
  const column = (name, texts) => `<div class="s"><h3>${name}</h3>${rowsOf('div', texts)}</div>`;
  const found = await outlineOf(`<div>${column('Offen', ['Alma', 'Bruno'])}${column('Fertig', ['Cleo'])}</div>`);
  assert.deepEqual(
    found.map(({ children }) => children.length),
    [3, 2],
  );
});

const namesIn = (entries) => entries.map(({ name }) => name);

test('an equal row is called by what tells it from the others, not by what they repeat', async () => {
  const row = (state, title, place) =>
    `<li class="z"><div class="h"><b class="s">${state}</b><span>${title}</span></div><div class="o"><span>${place}</span><i>7 Tage</i></div></li>`;
  const rows = [
    row('Neu', 'Hecke schneiden', 'Hof 1'),
    row('Eilt', 'Tor klemmt', 'Hof 2'),
    row('Neu', 'Licht flackert', 'Hof 3'),
  ];
  const found = await outlineOf(`<ul>${rows.join('')}</ul>`);
  assert.deepEqual(namesIn(found), ['Hecke schneiden', 'Tor klemmt', 'Licht flackert']);
});

test('a mark that only some rows have, or that looks different, does not name its row', async () => {
  const row = (mark, title) => `<div class="w"><article>${mark}<p>${title}</p><p>Mehr dazu</p></article></div>`;
  const mark = (look, text) => `<strong class="${look}">${text}</strong>`;
  const found = await outlineOf(
    `<div>${row(mark('rot', 'Heute'), 'Alma')}${row('', 'Bruno')}${row(mark('blau', 'Morgen'), 'Cleo')}${row('', 'Dora')}</div>`,
  );
  assert.deepEqual(namesIn(found), ['Alma', 'Bruno', 'Cleo', 'Dora']);
});

test('a group called by a text directly in it is no row of its own, one of several equal ones is', async () => {
  const group = (look, title) => `<div class="${look}"><h3 class="big">${title}</h3><p>Seit ${title}</p></div>`;
  const around = (groups) => outlineOf(`<img alt="Hof" src="data:," width="90" height="90"><div>${groups}</div>`);
  const nested = await around(`<div class="two">${group('one', 'Alma')}<a href="#">Mehr</a></div>`);
  assert.deepEqual(drawnOf(nested), ['Hof', 'Alma', 'Seit Alma', 'Mehr']);
  const equal = await around(`${group('one', 'Alma')}${group('one', 'Bruno')}<a href="#">Mehr</a>`);
  assert.deepEqual(namesIn(equal.at(-1).children ?? equal), ['Alma', 'Bruno', 'Mehr']);
});

test('two rows with the same title keep it, a number names a row only when nothing else tells it apart', async () => {
  const row = (title, number) => `<li class="z"><p>${title}</p><b>${number}</b></li>`;
  const list = (rows) => outlineOf(`<ul>${rows.map(([title, number]) => row(title, number)).join('')}</ul>`);
  const titled = [
    ['Krug', 12],
    ['Vase', 14],
    ['Krug', 16],
    ['Teller', 18],
  ];
  assert.deepEqual(
    namesIn(await list(titled)),
    titled.map(([title]) => title),
  );
  const numbered = [
    ['Platz', 12],
    ['Platz', 14],
    ['Platz', 16],
    ['Platz', 18],
  ];
  assert.deepEqual(
    namesIn(await list(numbered)),
    numbered.map(([, number]) => `${number}`),
  );
});

test('a control is one row with its words, a hidden one is none, a picture has its description', async () => {
  const found = await outlineOf(
    '<div><button><span><b>Los</b></span></button><button class="gone">Weg</button><input placeholder="Suche"><p>Ein <b>gutes</b> Wort, <a href="#">mehr</a></p><img alt="Hof" src="data:," width="90" height="90"></div>',
  );
  assert.deepEqual(drawnOf(found), ['Los', 'Suche', ['Ein gutes Wort, mehr', ['mehr']], 'Hof']);
});

test('a picture without a description says nothing of what Studio wrote on it', async () => {
  const media = (alt) =>
    `<img data-image-state="placeholder" alt="${alt}" title="Kopf 4:3" src="data:," width="90" height="90">`;
  const found = await outlineOf(`<div>${media('')}<p>Hof</p>${media('Tor')}</div>`);
  const rows = outlineRowsOf(found, { parent: 'start/a', names: new Map() });
  assert.deepEqual(
    rows.map(({ label }) => label),
    ['Bild', 'Hof', 'Tor'],
  );
});

test('what a list repeats for the eye alone is there once, a hidden thing of its own stays', async () => {
  const slide = (text, attributes = '') =>
    `<div class="k" ${attributes}><div><h3 class="big">${text}</h3><img data-image="${text}" alt="" src="data:," width="90" height="90"></div></div>`;
  const copy = 'aria-hidden="true" inert';
  const loop = await outlineOf(
    `<div>${slide('Alma', copy)}${slide('Bruno', copy)}${slide('Alma', 'aria-label="1 of 2"')}${slide('Bruno', 'aria-label="2 of 2"')}${slide('Alma', copy)}${slide('Bruno', copy)}</div>`,
  );
  assert.deepEqual(namesIn(loop), ['Alma', 'Bruno']);
  const band = '<p>Hof</p><p>Tor</p>';
  assert.deepEqual(drawnOf(await outlineOf(`<div><div>${band}</div><div aria-hidden="true">${band}</div></div>`)), [
    'Hof',
    'Tor',
  ]);
  const read = '<p style="position:absolute;width:1px;height:1px;overflow:hidden">4,5</p>';
  assert.deepEqual(
    drawnOf(await outlineOf(`<div><p aria-hidden="true">4,5</p>${read}<p aria-hidden="true">Hof</p></div>`)),
    ['4,5', 'Hof'],
  );
});

test('every picture of the product has a row that leads to it', async () => {
  const names = new Map([['karte', 'Karte']]);
  const media = (image, alt = '', size = 90) =>
    `<img data-image="${image}" alt="${alt}" src="data:," width="${size}" height="${size}">`;
  const pictures = async (html, images) => {
    const found = await outlineOf(html);
    const seen = (rows) =>
      rows.flatMap(({ label, image, children }) => [...(image ? [[image, label]] : []), ...seen(children)]);

    return seen(outlineRowsOf(withUndrawnImages(found, { images }), { parent: 'start/a', names }));
  };
  const hof = { id: 'hof', label: 'Hof' };
  assert.deepEqual(await pictures(`<div>${media('hof', 'Hof')}<p>Text</p>${media('hof', 'Hof')}</div>`, [hof]), [
    ['hof', 'Hof'],
    ['hof', 'Hof'],
  ]);
  assert.deepEqual(await pictures(`<div studio-component-karte>${media('tor', '', 20)}</div>`, []), [['tor', 'Bild']]);
  assert.deepEqual(
    await pictures(`<h2>Raum</h2><details><summary>Mehr</summary>${media('hof', 'Hof')}</details>`, [hof]),
    [['hof', 'Hof']],
  );
  assert.deepEqual(await pictures('<h2>Raum</h2><p>Text</p>', []), []);
});

test('a control is called by its label or its present value, not by all its options', async () => {
  const options = '<option>Alle Orte</option><option selected>Hof 1</option><option>Hof 2</option>';
  const found = await outlineOf(
    `<div><label><span>Ort</span><select>${options}</select></label><p>Hof</p><select>${options}</select><input value="Alma"><input type="checkbox"></div>`,
  );
  assert.deepEqual(drawnOf(found), ['Ort', 'Hof', 'Hof 1', 'Alma', '']);
});

test('a text of punctuation alone is no row, a number or a word beside one is', async () => {
  const found = await outlineOf('<div><p>Hof</p><span>, </span><p>– 12</p><p>·</p><p>Tor.</p></div>');
  assert.deepEqual(drawnOf(found), ['Hof', '– 12', 'Tor.']);
});

test('a field and its own label are one row, wherever the label stands', async () => {
  const found = await outlineOf(
    `<div><div><label for="a">Name</label><input id="a"></div><div><i data-sdk="schild" id="o"><span>Ort</span></i><input aria-labelledby="o"></div><label>Tag <input></label>
    <div><span id="t">Art</span><div role="radiogroup" aria-labelledby="t"><button>Krug</button><button>Vase</button></div></div>
    <fieldset><legend>Farbe</legend><button>Rot</button><button>Blau</button></fieldset>
    <label for="weg">Ohne Feld</label></div>`,
  );
  assert.deepEqual(drawnOf(found), [
    'Name',
    'Ort',
    'Tag',
    ['Art', ['Krug', 'Vase']],
    ['Farbe', ['Rot', 'Blau']],
    'Ohne Feld',
  ]);
});

test('an ornament without words is no row, a field without a label is one', async () => {
  const found = await outlineOf(
    '<div><p>Hof</p><span data-sdk="farbe" style="display:flex"><i style="display:block;width:20px;height:20px"></i></span><input></div>',
  );
  assert.deepEqual(drawnOf(found), ['Hof', '']);
});

test('other names, texts and tag kinds build the same tree', async () => {
  const shape = (entries) => entries.map(({ children }) => shape(children ?? []));
  const one = `<div><h2 class="big">Leute</h2><ul class="g">${rowsOf('li', CARDS)}</ul><footer><p>Ende</p><a href="#">Mehr</a></footer></div>`;
  const other = one
    .replaceAll(/(<\/?)(?:h2|h3|p)\b/gu, '$1div')
    .replaceAll(/(<\/?)(?:ul|li|footer)\b/gu, '$1section')
    .replaceAll('class="k"', 'class="zz"')
    .replaceAll(/Leute|Alma|Bruno|Cleo|Seit|Ende|Mehr/gu, (word) => `${[...word].reverse().join('')} x`);
  assert.deepEqual(shape(await outlineOf(other)), shape(await outlineOf(one)));
});

test('uses of one component carry its name, several of one parent their words too', () => {
  const names = new Map([['karte', 'Karte']]);
  const use = (name) => ({ name, component: 'karte' });
  const labels = (entries) => outlineRowsOf(entries, { parent: 'start/a', names }).map(({ label }) => label);
  assert.deepEqual(labels([use('Alma')]), ['Karte']);
  assert.deepEqual(labels([use('Alma'), use('Bruno'), { name: 'Mehr' }]), ['Karte · Alma', 'Karte · Bruno', 'Mehr']);
});

test('a component keeps the row of the one picture without a name in it', () => {
  const [row] = outlineRowsOf([{ name: '', component: 'karte', children: [{ name: '', picture: true }] }], {
    parent: 'start/a',
    names: new Map([['karte', 'Karte']]),
  });
  assert.deepEqual(
    row.children.map(({ label }) => label),
    ['Bild'],
  );
});

test('desktop and phone are one tree, equal rows have values of their own, many entries start folded', () => {
  const leaf = (name) => ({ name });
  assert.deepEqual(
    outlineUnionOf(
      [{ name: 'A', children: [leaf('x'), leaf('y')] }, leaf('B')],
      [leaf('A'), leaf('Menü'), leaf('x'), leaf('B')],
    ),
    [{ name: 'A', children: [leaf('x'), leaf('y')] }, leaf('Menü'), leaf('B')],
  );
  const children = outlineRowsOf(
    Array.from({ length: 50 }, () => leaf('gleich')),
    { parent: 'start/a', names: new Map() },
  );
  assert.equal(new Set(children.map(({ value }) => value)).size, 50);
  assert.deepEqual(openedRowsOf({ value: 'a', children }), []);
  assert.deepEqual(openedRowsOf({ value: 'a', children: children.slice(0, 3) }), ['a']);
});

const NAMES = new Map([
  ['karte', 'Karte'],
  ['stand', 'Stand'],
]);
const labelsTo = (entries, place) =>
  outlineWayTo(outlineRowsOf(entries, { parent: 'start/a', names: NAMES }), place).map(({ label }) => label);
const card = (name) =>
  `<article studio-component-karte><h3 class="big">${name}</h3><p studio-component-stand><b>Seit ${name}</b></p></article>`;

test('each place of a repeated component leads to its own row, a copy for the eye to the row it repeats', async () => {
  const cards = CARDS.map(card).join('');
  const found = await outlineOf(`<div>${cards}</div>`);
  assert.deepEqual(labelsTo(found, { id: 'karte', at: 1 }), ['Karte · Bruno']);
  assert.deepEqual(labelsTo(found, { id: 'stand', at: 2 }), ['Karte · Cleo', 'Stand']);
  assert.deepEqual(labelsTo(found, { id: 'stand', at: 3 }), []);

  const copied = await outlineOf(`<div><div>${cards}</div><div aria-hidden="true">${cards}</div></div>`);
  assert.deepEqual(labelsTo(copied, { id: 'karte', at: 4 }).at(-1), 'Karte · Bruno');
  assert.deepEqual(labelsTo(copied, { id: 'stand', at: 5 }).at(-2), 'Karte · Cleo');
});

test('a place only the phone draws leads to the row of the equal one on the desktop', () => {
  const use = (name, at) => ({ name, component: 'karte', places: [at] });
  const union = outlineUnionOf(
    [{ name: 'Reihe', children: [use('Alma', 0), use('Bruno', 1)] }],
    [use('Alma', 2), use('Bruno', 3)],
  );
  assert.equal(labelsTo(union, { id: 'karte', at: 3 }).at(-1), 'Karte · Bruno');
});

test('a click in the marked section marks the outermost component, each further one the next inside', () => {
  const hit = [
    { id: 'karte', at: 1 },
    { id: 'stand', at: 1 },
  ];
  assert.deepEqual(deeperPlacesOf(undefined, hit), hit.slice(0, 1));
  assert.deepEqual(deeperPlacesOf(hit[0], hit), hit);
  assert.deepEqual(deeperPlacesOf(hit[1], hit), hit);
  assert.deepEqual(deeperPlacesOf({ id: 'karte', at: 0 }, hit), hit.slice(0, 1));
  assert.deepEqual(deeperPlacesOf(hit[0], []), []);
});
