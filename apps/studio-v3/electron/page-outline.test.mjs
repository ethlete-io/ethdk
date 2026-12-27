import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import {
  alikeUseSelectorOf,
  openedRowsOf,
  componentOutlineNodeValueOf,
  outlineRowsOf,
  outlineTwinOf,
  sectionOutlineOf,
  outlineWayTo,
  withUndrawnImages,
} from '../src/app/page-outline.ts';
import { looseSetOf } from '../src/app/data-set-way.ts';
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

test('what a list repeats for the eye alone is there once, and hidden decoration has no row', async () => {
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
  assert.deepEqual(drawnOf(await outlineOf('<div aria-hidden="true"><p>Hof</p></div><p>Tor</p>')), ['Tor']);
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
  assert.deepEqual(await pictures(`<div>${media('tor', '', 90)}</div>`, []), [['tor', 'Bild']]);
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

const NAMES = new Map([
  ['karte', 'Karte'],
  ['stand', 'Stand'],
]);
const listed = (rows) =>
  rows.map(({ label, count, children }) => [count ? `${label} ${count}` : label, ...listed(children)]);
const listOf = (entries) => listed(outlineRowsOf(entries, { parent: 'start/a', names: NAMES }));
const use = (name, children) => ({ name, component: 'karte', ...(children && { children }) });

test('a nameless box is no row, its children stand in its place', async () => {
  const box = (children) => ({ name: children[0].name, group: 'entries', children });
  assert.deepEqual(
    listOf([{ name: 'Titel' }, box([{ name: 'Eins' }, box([{ name: 'Zwei' }, { name: '' }])]), { name: 'Ende' }]),
    [['Titel'], ['Eins'], ['Zwei'], ['Ende']],
  );
  assert.deepEqual(listOf([{ name: 'Leute', children: [box([{ name: 'Alma' }, { name: 'Bruno' }])] }]), [
    ['Leute', ['Alma'], ['Bruno']],
  ]);
  const drawn = await outlineOf(
    '<h2>Übersicht</h2><div><button>Öffnen</button><a href="#">Weiter</a></div><p>Ende</p><input>',
  );
  assert.deepEqual(listOf(drawn), [['Übersicht'], ['Öffnen'], ['Weiter'], ['Ende']]);
});

test('a repeat is one row with its count, its entries are named by their own words', () => {
  assert.deepEqual(listOf([use('Alma')]), [['Karte']]);
  assert.deepEqual(listOf([use('Alma'), use('', [{ name: 'Bruno' }]), { name: 'Mehr' }, use('Cleo')]), [
    ['Karte 2', ['Alma'], ['Bruno']],
    ['Mehr'],
    ['Karte'],
  ]);
  const box = { name: 'Alma', group: 'entries', children: [use('Alma'), use('Bruno')] };
  assert.deepEqual(listOf([box, { ...box, children: [use('Cleo')] }]), [['Karte 3', ['Alma'], ['Bruno'], ['Cleo']]]);
});

test('a component use has no child rows', () => {
  const inside = [{ name: 'Seit Alma' }, { name: 'Neu', component: 'stand' }, { name: '', picture: true }];
  assert.deepEqual(listOf([use('Alma', inside)]), [['Karte']]);
  assert.deepEqual(listOf([use('Alma', inside), use('Bruno', inside)]), [['Karte 2', ['Alma'], ['Bruno']]]);
});

test('a section lists what the shown device draws, never what the other one draws', () => {
  const heading = { name: 'Titel' };
  const outlines = {
    'a.html': {
      desktop: { sections: { s: [heading] } },
      phone: { sections: { s: [heading, { name: 'Menü' }] } },
    },
  };
  const labels = (device) =>
    outlineRowsOf(sectionOutlineOf(outlines, { file: 'a.html', id: 's', device }), {
      parent: 'start/a',
      names: new Map(),
    }).map(({ label }) => label);

  assert.deepEqual(labels('desktop'), ['Titel']);
  assert.deepEqual(labels('phone'), ['Titel', 'Menü']);
});

test('equal rows have values of their own, many entries start folded', () => {
  const children = outlineRowsOf(
    Array.from({ length: 50 }, () => ({ name: 'gleich' })),
    { parent: 'start/a', names: new Map() },
  );
  assert.equal(new Set(children.map(({ value }) => value)).size, 50);
  assert.deepEqual(openedRowsOf({ value: 'a', children }), []);
  assert.deepEqual(openedRowsOf({ value: 'a', children: children.slice(0, 3) }), ['a']);
});

test('a row has its twin in another drawing only when the two list equally many like it', () => {
  const drawn = (file, entries) => {
    const parent = componentOutlineNodeValueOf(file, 'a');

    return { parent, rows: outlineRowsOf(entries, { parent, names: new Map() }) };
  };
  const twinsOf = (entries, others) => {
    const from = drawn('b.html', entries);
    const to = drawn('a.html', others);
    const flat = (rows) => rows.flatMap((row) => [row, ...flat(row.children)]);

    return flat(from.rows).map(({ value }) => flat(to.rows).indexOf(outlineTwinOf(value, { from, to })));
  };
  const [one, two] = [{ name: 'Offen' }, { name: 'Frei' }];
  const box = (...children) => ({ name: 'Liste', children });

  assert.deepEqual(twinsOf([one], [one, one]), [-1]);
  assert.deepEqual(twinsOf([one, one], [one]), [-1, -1]);
  assert.deepEqual(twinsOf([one, two], [two, one, one]), [-1, 0]);
  assert.deepEqual(twinsOf([one, one], [two, one, one]), [1, 2]);
  assert.deepEqual(twinsOf([one], [one, { name: 'Offen|1' }]), [0]);
  assert.deepEqual(twinsOf([box(one, two)], [box(one, one, two)]), [0, -1, 3]);
  assert.deepEqual(twinsOf([box(two)], [box(one), box(two)]), [-1, -1]);
});

const labelsTo = (entries, place) =>
  outlineWayTo(outlineRowsOf(entries, { parent: 'start/a', names: NAMES }), place).map(({ label }) => label);
const card = (name) =>
  `<article studio-component-karte><h3 class="big">${name}</h3><p studio-component-stand><b>Seit ${name}</b></p></article>`;

test('each place of a repeated component leads to its own row, a copy for the eye to the row it repeats, a component in it to none', async () => {
  const cards = CARDS.map(card).join('');
  const found = await outlineOf(`<div>${cards}</div>`);
  assert.deepEqual(labelsTo(found, { id: 'karte', at: 1 }), ['Karte', 'Bruno']);
  assert.deepEqual(labelsTo(found, { id: 'stand', at: 2 }), []);

  const copied = await outlineOf(`<div><div>${cards}</div><div aria-hidden="true">${cards}</div></div>`);
  assert.deepEqual(labelsTo(copied, { id: 'karte', at: 4 }), ['Karte', 'Bruno']);
});

test('a component use tells its selector only when its names, or those around it, are those of another use', () => {
  const NAMED = new Map([
    ['karte', 'Karte'],
    ['stand', 'Stand'],
  ]);
  const selectorOf = (entries, place) => {
    const rows = outlineRowsOf(entries, { parent: 'start/a', names: NAMED, inside: true });

    return alikeUseSelectorOf(rows, outlineWayTo(rows, place));
  };
  const placed = (name, at, more) => ({ name, component: 'karte', places: [at], selector: `karte-${at}`, ...more });
  const stand = (at) => ({ name: 'Offen', component: 'stand', places: [at], selector: `stand-${at}` });
  const between = { name: 'Dazwischen' };

  assert.equal(selectorOf([placed('Alma', 0)], { id: 'karte', at: 0 }), null);
  assert.equal(selectorOf([placed('Alma', 0), placed('Bruno', 1)], { id: 'karte', at: 1 }), null);
  assert.equal(selectorOf([placed('Alma', 0), placed('Alma', 1)], { id: 'karte', at: 1 }), 'karte-1');
  assert.equal(selectorOf([placed('Alma', 0), between, placed('Bruno', 1)], { id: 'karte', at: 0 }), 'karte-0');

  const holding = (first, second) => [
    placed(first, 0, { children: [stand(0)] }),
    placed(second, 1, { children: [stand(1)] }),
  ];
  assert.equal(selectorOf(holding('Alma', 'Bruno'), { id: 'stand', at: 1 }), null);
  assert.equal(selectorOf(holding('Alma', 'Alma'), { id: 'stand', at: 1 }), 'stand-1');
});

test('the row of a repeat names its data set: the uses of a component, pictures, or else the row around plain entries', async () => {
  const setsIn = async (body) => {
    const rows = outlineRowsOf(await outlineOf(body), { parent: 'start/a', names: NAMES });

    return [looseSetOf(rows) ?? null, rows.map(({ label, set }) => [label, set ?? null])];
  };
  const fed = (html) => html.replace(/^<\w+/u, '$& data-set="liste"');

  assert.deepEqual(await setsIn(`<div>${CARDS.map((name) => fed(card(name))).join('')}</div>`), [
    null,
    [['Karte', 'liste']],
  ]);
  assert.deepEqual(await setsIn(`<div>${CARDS.map(card).join('')}</div>`), [null, [['Karte', null]]]);
  assert.deepEqual(await setsIn(`<ul>${CARDS.map((name) => fed(`<li>${name}</li>`)).join('')}</ul>`), [
    'liste',
    CARDS.map((name) => [name, null]),
  ]);
  assert.deepEqual(
    await setsIn(`<ul>${CARDS.map((name, at) => `<li data-set="liste-${at}">${name}</li>`).join('')}</ul>`),
    [null, CARDS.map((name) => [name, null])],
  );
});
