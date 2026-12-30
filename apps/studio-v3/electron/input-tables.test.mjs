import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { bausteineIn, drawComponentsIn } from './bausteine.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { startStateOf } from './product-state.mjs';

const tablesOf = (t, id, { tag, html, source, drawings }) => {
  const folder = mkdtempSync(join(tmpdir(), 'input-tables-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const dir = join(folder, 'components', id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${id}.json`), JSON.stringify({ name: id, tag }));
  writeFileSync(join(dir, `${id}.html`), html);
  writeFileSync(join(dir, `${id}.component.ts`), source);
  writeFileSync(join(dir, `${id}.drawings.html`), drawings);
  assert.equal(bausteineIn(folder, 'probe').length, 1);
  const component = { id };
  assert.deepEqual(drawComponentsIn(folder, [component]), []);

  return component.drawings.map(({ id: drawing, name, isTriedOnly, error }) => {
    assert.equal(error, undefined);
    const markup = readFileSync(join(dir, 'drawings', drawing, `${drawing}.html`), 'utf8');
    const all = (pattern) => [...markup.matchAll(pattern)].map(([, text]) => text);

    return {
      name,
      isTriedOnly: !!isTriedOnly,
      isTable: markup.includes('data-use-table'),
      columns: all(/<th scope="col"[^>]*>([^<]*)</gu),
      rows: all(/<th scope="row">([^<]*)</gu),
      markup,
    };
  });
};

const standingOf = (drawings) => drawings.filter(({ isTriedOnly }) => !isTriedOnly);

const BUTTON = {
  tag: 'button',
  html: '{{ text() }}',
  source:
    "type Art = 'voll' | 'leise'; type Ton = 'ruhig' | 'laut'; export class Knopf { public art = input<Art>('voll'); public ton = input<Ton>('ruhig'); public besetzt = input(false); public text = input('Senden'); }",
  drawings: '<div data-drawing="Normal" class="w"><button studio-component-knopf type="button"></button></div>',
};
const NOTE = {
  tag: 'p',
  html: '{{ stand() }}',
  source: "export class Stand { public stand = input<'offen' | 'fertig' | 'verpasst'>('offen'); }",
  drawings:
    '<p data-drawing="Offen" studio-component-stand></p><p data-drawing="Fertig" studio-component-stand stand="fertig"></p>',
};

test('a component to operate shows each pair of its unions and each flag beside the states of the browser', (t) => {
  const [held, ...tables] = tablesOf(t, 'knopf', BUTTON);
  assert.deepEqual([held.name, held.isTriedOnly, held.isTable], ['Normal', true, false]);
  assert.deepEqual(
    tables.map(({ name, rows }) => [name, rows]),
    [
      ['Voll', ['Ruhig · Normal', 'Laut']],
      ['Leise', ['Ruhig', 'Laut']],
      ['Besetzt: An', []],
    ],
  );
  for (const { columns } of tables) assert.deepEqual(columns, ['Default', 'Hover', 'Focus', 'Active', 'Disabled']);
  assert.match(tables[1].markup, /data-use art="leise" ton="laut"/u);
  assert.match(tables[2].markup, /data-use \[besetzt\]="true" \[disabled\]="true"/u);
});

test('a component without anything to operate shows only the values the agent did not draw', (t) => {
  const [offen, fertig, ...tables] = tablesOf(t, 'stand', NOTE);
  assert.deepEqual([offen.name, fertig.name], ['Offen', 'Fertig']);
  assert.equal(tables.length, 1);
  assert.deepEqual(tables[0].columns, []);
  assert.match(tables[0].markup, /data-use-line="stand=verpasst"/u);
  assert.doesNotMatch(tables[0].markup, /data-use-line="(?:rest|stand=fertig)"/u);
});

test('a native table row keeps its state columns and has no stacked cell titles', (t) => {
  const drawings = tablesOf(t, 'zeile', {
    tag: 'tr',
    html: '<td><button type="button">{{ stand() }}</button></td>',
    source: NOTE.source,
    drawings: '<table data-drawing="Offen"><tbody><tr studio-component-zeile></tr></tbody></table>',
  });
  const table = drawings.find(({ isTable }) => isTable);
  assert.deepEqual(table.columns, ['Default', 'Hover', 'Focus', 'Active']);
  assert.doesNotMatch(table.markup, /data-use-cell-title/u);
  assert.match(table.markup, /<tbody><tr data-use[^>]*studio-component-zeile/u);
});

test('a component whose inputs declare no set of values keeps what it shows', (t) => {
  const drawings = tablesOf(t, 'stand', {
    ...NOTE,
    source: "export class Stand { public stand = input('offen'); }",
  });
  assert.deepEqual(
    drawings.map(({ name }) => name),
    ['Offen', 'Fertig'],
  );
});

const partOf = (id, { tag, html, source }) => ({
  [`components/${id}/${id}.json`]: JSON.stringify({ name: id, tag }),
  [`components/${id}/${id}.html`]: html,
  [`components/${id}/${id}.css`]: '',
  [`components/${id}/${id}.component.ts`]: source,
});

const placedOn = async (t, id, { page, ...part }) => {
  const root = mkdtempSync(join(tmpdir(), 'input-tables-page-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const product = join(root, '.ethlete', 'design', 'produkt-a');
  await writeSplitPage(product, {
    'pages/start/page.html': page,
    'pages/start/page.css': '',
    'pages/start/page.component.ts': 'export class Seite {}',
    ...partOf(id, part),
  });
  const { components } = (await startStateOf(product)).page;

  return standingOf(components.find((one) => one.id === id).drawings).map(({ id: drawing, name }) => [drawing, name]);
};

test('a component without drawings of the agent shows its place only as a cell of the table', async (t) => {
  const page =
    '<main data-section="kasse" data-name="Kasse"><button studio-component-knopf type="button"></button></main>';
  assert.deepEqual(await placedOn(t, 'knopf', { ...BUTTON, page }), [
    ['knopf-use-inputs-1', 'Voll'],
    ['knopf-use-inputs-2', 'Leise'],
    ['knopf-use-inputs-3', 'Besetzt: An'],
  ]);
});

test('a second place with another text stays beside the table', async (t) => {
  const page =
    '<main data-section="tafel" data-name="Tafel"><p studio-component-stand ort="Nord"></p><p studio-component-stand ort="Ost"></p></main>';
  const source =
    "export class Stand { public ort = input.required<string>(); public stand = input<'offen' | 'fertig'>('offen'); }";
  assert.deepEqual(await placedOn(t, 'stand', { ...NOTE, html: '{{ ort() }} {{ stand() }}', source, page }), [
    ['stand-use-2', 'Ost'],
    ['stand-use-inputs-1', 'stand'],
  ]);
});

test('a drawing of the agent leaves for the cell that shows the same, one with another content stays', (t) => {
  const drawn = (name, inputs, text = '') =>
    `<div data-drawing="${name}" class="w"><button studio-component-knopf ${inputs}${text} type="button"></button></div>`;
  const drawings = [drawn('Normal', ''), drawn('Laut', 'ton="laut"'), drawn('Lang', 'ton="laut"', ' text="Los"')].join(
    '',
  );
  assert.deepEqual(
    standingOf(tablesOf(t, 'knopf', { ...BUTTON, drawings })).map(({ name }) => name),
    ['Lang', 'Voll', 'Leise', 'Besetzt: An'],
  );
});

test('a second place that differs only in a value of the table is its cell', async (t) => {
  const page =
    '<main data-section="tafel" data-name="Tafel"><p studio-component-stand></p><p studio-component-stand stand="fertig"></p></main>';
  assert.deepEqual(await placedOn(t, 'stand', { ...NOTE, page }), [['stand-use-inputs-1', 'stand']]);
});

const LINK = {
  tag: 'a',
  html: '{{ ziel() }}',
  source: "export class Verweis { public ziel = input('Tabelle'); public rang = input<'haupt' | 'neben'>('haupt'); }",
};
const linkDrawn = (name, more = '', on = '') =>
  `<nav data-drawing="${name}"${on}><a studio-component-verweis href="#t"${more}></a></nav>`;
const buttonDrawn = (name, more = '', on = '') =>
  `<div data-drawing="${name}" class="w"${on}><button studio-component-knopf type="button"${more}></button></div>`;

test('shop: a drawing for a state of the browser leaves for its cell, any difference keeps it', (t) => {
  const drawings = [
    buttonDrawn('Berührt', '', ' data-when=":hover"'),
    buttonDrawn('Normal'),
    buttonDrawn('Laut gedrückt', ' ton="laut"', ' data-when="[studio-component-knopf]:active:hover"'),
    buttonDrawn('Nur gedrückt', '', ' data-when=":active"'),
    buttonDrawn('Anderer Text', ' text="Los"', ' data-when=":hover"'),
    buttonDrawn('Gesperrt berührt', ' disabled', ' data-when=":hover"'),
    buttonDrawn('Teil berührt', '', ' data-when=".w:hover"'),
  ].join('');
  const [held, ...standing] = tablesOf(t, 'knopf', { ...BUTTON, drawings });
  assert.deepEqual([held.name, held.isTriedOnly], ['Normal', true]);
  assert.deepEqual(
    standing.map(({ name }) => name),
    ['Nur gedrückt', 'Anderer Text', 'Gesperrt berührt', 'Teil berührt', 'Voll', 'Leise', 'Besetzt: An'],
  );
});

test('club: a link drawn with the focus leaves for its cell, one after another link stays', (t) => {
  const second = `<nav data-drawing="Zweiter" data-when=":focus-visible"><a href="#x">x</a><a studio-component-verweis href="#t"></a></nav>`;
  const drawings = [
    linkDrawn('Ruhe'),
    linkDrawn('Fokus', ' rang="neben"', ' data-when="a:focus-visible"'),
    second,
  ].join('');
  assert.deepEqual(
    standingOf(tablesOf(t, 'verweis', { ...LINK, drawings })).map(({ name }) => name),
    ['Zweiter', 'verweis'],
  );
});

test('shop: a row carries the name of each drawing at rest it shows once, none that says its title', (t) => {
  const drawings = [
    buttonDrawn('Bereit'),
    buttonDrawn('Berührt', '', ' data-when=":hover"'),
    buttonDrawn('bereit'),
    buttonDrawn('Laut gedrückt', ' ton="laut"', ' data-when=":hover:active"'),
    buttonDrawn('Laut', ' ton="laut"'),
    buttonDrawn('Leise', ' art="leise"'),
    buttonDrawn('Besetzt', ' [besetzt]="true"'),
    buttonDrawn('Senden &amp; {warten}', ' [besetzt]="true"'),
    buttonDrawn('Anderer Text', ' ton="laut" text="Los"'),
  ].join('');
  const tables = tablesOf(t, 'knopf', { ...BUTTON, drawings }).filter(({ isTable }) => isTable);
  assert.deepEqual(
    tables.map(({ name, rows }) => [name, rows]),
    [
      ['Voll', ['Ruhig · Bereit', 'Laut']],
      ['Leise', ['Ruhig', 'Laut']],
      ['Besetzt: An · Senden & {warten}', []],
    ],
  );
});

test('club: a drawing at rest and one of another value each name their own row', (t) => {
  const drawings = [
    linkDrawn('Zur Tabelle'),
    linkDrawn('Angesprungen', '', ' data-when=":focus-visible"'),
    linkDrawn('Zum Verein', ' rang="neben"'),
  ].join('');
  const tables = tablesOf(t, 'verweis', { ...LINK, drawings }).filter(({ isTable }) => isTable);
  assert.deepEqual(
    tables.map(({ rows }) => rows),
    [['Haupt · Zur Tabelle', 'Neben · Zum Verein']],
  );
});

test('a table with one row carries the title of the row', (t) => {
  const states = ['', ':hover', ':focus-visible', ':hover:active'];
  const drawings = [
    ...states.map((when) => linkDrawn(`Ruhe ${when}`, ' rang="haupt"', when && ` data-when="${when}"`)),
    linkDrawn('Berührt', ' rang="neben"', ' data-when=":hover"'),
  ].join('');
  const tables = tablesOf(t, 'verweis', { ...LINK, drawings }).filter(({ isTable }) => isTable);
  assert.deepEqual(
    tables.map(({ name, rows }) => [name, rows]),
    [['Neben', []]],
  );
});
