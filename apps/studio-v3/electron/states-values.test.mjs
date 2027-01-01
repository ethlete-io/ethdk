import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { statesTurnOf } from './states-turn.mjs';

const IMAGE = (input) => `<studio-media kind="image" purpose="Bild" aspect="4:3" [asset]="${input}()"></studio-media>`;
const set = (name, images, rows) =>
  JSON.stringify({ name, fields: Object.fromEntries(Object.keys(rows[0]).map((key) => [key, key])), images, rows });
const sourceOf = (inputs, more = '') =>
  `export class Teil { ${inputs.map((name) => `readonly ${name} = input('');`).join(' ')} ${more} }`;
const PAGE = { 'pages/start/page.json': JSON.stringify({ free: true, split: true, name: 'Start' }) };

const PRODUCTS = {
  bootsverleih: {
    id: 'boot',
    list: 'flotte',
    text: 'kennung',
    image: 'foto',
    row: 'aufnahme',
    rows: [
      { name: 'Seeadler', aufnahme: 'seeadler-am-steg' },
      { name: 'Kormoran', aufnahme: 'kormoran-im-schilf' },
    ],
    files: {
      ...PAGE,
      'pages/start/page.html':
        '@for (one of boote(); track one.name) { <a studio-component-boot [kennung]="one.name" [foto]="one.aufnahme" href="#"></a> } <div studio-component-flotte [boote]="boote()"></div>',
      'pages/start/page.component.ts': "export class Seite { protected readonly boote = injectStudioRows('boote'); }",
      'components/flotte/flotte.html': `@for (one of boote(); track one.name) { <p>{{ one.name }}</p>${IMAGE('one.aufnahme').replace('()', '')} }`,
      'components/flotte/flotte.component.ts':
        'export class Flotte { readonly boote = input<{ name: string; aufnahme: string }[]>([]); }',
    },
  },
  nachbarschaft: {
    id: 'werkzeug',
    list: 'regal',
    text: 'titel',
    image: 'ansicht',
    row: 'bild',
    rows: [
      { name: 'Leiter', bild: 'leiter-an-der-wand' },
      { name: 'Hobel', bild: 'hobel-auf-der-bank' },
    ],
    files: {
      ...PAGE,
      'pages/start/page.html': '<section studio-element-geraete data-section="geraete"></section>',
      'pages/start/page.component.ts': 'export class Seite {}',
      'elements/geraete/geraete.html':
        '@for (eins of gezeigte(); track eins.name) { <div studio-component-werkzeug [titel]="eins.name" [ansicht]="eins.bild"></div> } <div studio-component-regal [boote]="leihgut().slice(0, 2)"></div>',
      'elements/geraete/geraete.component.ts':
        "export class Geraete { protected readonly leihgut = injectStudioRows('boote'); protected readonly gezeigte = computed(() => this.leihgut()); }",
      'components/regal/regal.html': `@for (one of boote(); track one.name) { ${IMAGE('one.bild').replace('()', '')} }`,
      'components/regal/regal.component.ts':
        'export class Regal { readonly boote = input<{ name: string; bild: string }[]>([]); }',
    },
  },
};

const HANDED = {
  bootsverleih: {
    page: (rows) => `protected readonly liegend = ${rows};`,
    place: '[liegendIn]="liegend"',
    section: 'liegendIn = input.required<object[]>(); get liegend() { return this.liegendIn(); }',
    loop: 'liegend',
  },
  nachbarschaft: {
    page: (rows) => `vorrat = ${rows} as const;`,
    place: '[reihe]="vorrat.slice(0, 2)"',
    section: 'readonly reihe = input<object[]>([]);',
    loop: 'reihe()',
  },
};

const filesOf = ({ id, text, image, row, rows, files }) => ({
  ...files,
  'data/boote.json': set('Liste', [row], rows),
  [`components/${id}/${id}.html`]: `${IMAGE(image)}<p>{{ ${text}() }}</p>`,
  [`components/${id}/${id}.component.ts`]: sourceOf([text, image]),
  'components/lose/lose.html': `${IMAGE(image)}<p>{{ ${text}() }}</p>`,
  'components/lose/lose.component.ts': sourceOf([text, image]),
});

const answered = async (t, product, id, markup) => {
  const folder = mkdtempSync(join(tmpdir(), 'studio-states-values-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  for (const [path, content] of Object.entries({ ...filesOf(product), ...product.own })) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
  const key = `components/${id}`;
  const prompts = [];
  const spawn = ({ onEvent }) => ({
    send: (prompt) => {
      prompts.push(prompt);
      const text = JSON.stringify({ states: { [key]: { content: markup, use: 'none' } } });
      queueMicrotask(() => {
        onEvent({ type: 'text', id: 'a', text });
        onEvent({ type: 'turn-end' });
      });
    },
    stop: () => undefined,
  });
  const { drawn, reason } = await statesTurnOf(folder, new Map([[key, ['content', 'use']]]), { spawn }).done;
  assert.equal(reason, null);

  return {
    html: drawn
      .get(key)
      .map((one) => one.html)
      .join('\n'),
    prompt: prompts[0],
  };
};
const drawingOf = (id, attributes) =>
  `<div data-drawing="Üblich"><div studio-component-${id} ${attributes}></div></div>`;

for (const [name, product] of Object.entries(PRODUCTS)) {
  const { id, list, text, image, row, rows } = product;
  const [first, second] = rows;

  test(`${name}: the question gives the values of each place, what a drawing leaves out stays out`, async (t) => {
    const markup = drawingOf(id, `${text}="${second.name}"`);
    const { html, prompt } = await answered(t, product, id, markup);
    assert.equal(html, markup);
    for (const one of rows) assert.ok(prompt.includes(JSON.stringify({ [text]: one.name, [image]: one[row] })));
  });

  test(`${name}: the rows a page holds itself and hands to a section are the values of its components`, async (t) => {
    const { page, place, section, loop } = HANDED[name];
    const files = {
      ...PAGE,
      'pages/start/page.html': `<section studio-element-reihe ${place}></section>`,
      'pages/start/page.component.ts': `export class Seite { ${page(`[{ wort: 'Erstes', datei: 'eins' }, { wort: 'Zweites', datei: 'zwei' }]`)} }`,
      'elements/reihe/reihe.html': `@for (one of ${loop}; track one.wort) { <p studio-component-${id} [${text}]="one.wort" [${image}]="one.datei"></p> }`,
      'elements/reihe/reihe.component.ts': `export class Reihe { ${section} }`,
    };
    const { prompt } = await answered(t, { ...product, files }, id, drawingOf(id, `${text}="Erstes" ${image}="eins"`));
    const given = JSON.stringify({ [text]: 'Erstes', [image]: 'eins' });
    const next = JSON.stringify({ [text]: 'Zweites', [image]: 'zwei' });
    assert.ok(prompt.includes(`Values at its place:\n${given}\n${next}`), prompt);
  });

  test(`${name}: a list of five rows reaches the question whole, a longer one ends with a whole row`, async (t) => {
    const many = (count, filler) =>
      Array.from({ length: count }, (_, index) => ({ name: `Nummer ${index}${filler}`, [row]: `datei-${index}` }));
    const lineOf = (one) => JSON.stringify({ [text]: one.name, [image]: one[row] });
    const askedFor = async (given) =>
      (await answered(t, { ...product, rows: given }, id, drawingOf(id, `${text}="Frei"`))).prompt;
    const five = many(5, '');
    assert.ok((await askedFor(five)).includes(`Values at its place:\n${five.map(lineOf).join('\n')}`));
    const long = many(8, 'x'.repeat(900));
    const [, given] = /Values at its place:\n((?:\{.*\n?)+)/u.exec(await askedFor(long));
    const lines = given.trim().split('\n');
    assert.ok(lines.length > 1 && lines.length < long.length);
    assert.deepEqual(lines, long.slice(0, lines.length).map(lineOf));
  });

  test(`${name}: a row that holds signals gives their start, a field nothing knows is left out of its row`, async (t) => {
    const { page, place, section, loop } = HANDED[name];
    const written = `[{ wort: 'Erstes', datei: this.weit, art: this.artVon(1) }, { wort: 'Zweites', datei: this.hoch, art: 'fest' }]`;
    const files = {
      ...PAGE,
      'pages/start/page.html': `<section studio-element-reihe ${place}></section>`,
      'pages/start/page.component.ts': `export class Seite { protected readonly weit = signal(60); protected readonly hoch = signal<number>(45); ${page(written)} }`,
      'elements/reihe/reihe.html': `@for (one of ${loop}; track one.wort) { <p studio-component-${id} [${text}]="one.wort" [${image}]="one.datei()" [art]="one.art"></p> }`,
      'elements/reihe/reihe.component.ts': `export class Reihe { ${section} }`,
    };
    const own = { [`components/${id}/${id}.component.ts`]: sourceOf([text, image, 'art']) };
    const { prompt } = await answered(t, { ...product, files, own }, id, drawingOf(id, `${text}="Erstes"`));
    const given = [
      { [text]: 'Erstes', [image]: 60 },
      { [text]: 'Zweites', [image]: 45, art: 'fest' },
    ];
    assert.ok(prompt.includes(`Values at its place:\n${given.map((one) => JSON.stringify(one)).join('\n')}`), prompt);
  });

  test(`${name}: a picture the product does not have becomes the one of its row`, async (t) => {
    const { html } = await answered(
      t,
      product,
      id,
      drawingOf(id, `${text}="${second.name}" ${image}="assets/gibt-es-nicht.jpg"`),
    );
    assert.ok(html.includes(`${image}="${second[row]}"`), html);
    assert.ok(!html.includes('gibt-es-nicht'));
  });

  test(`${name}: an empty picture and one of the product stay`, async (t) => {
    for (const given of ['', first[row]]) {
      const markup = drawingOf(id, `${text}="${second.name}" ${image}="${given}"`);
      assert.equal((await answered(t, product, id, markup)).html, markup);
    }
  });

  test(`${name}: a list takes the pictures of its rows for invented ones, an empty one stays`, async (t) => {
    const items = `[{ name: '${second.name}', ${row}: 'auch-erfunden' }, { name: '${first.name}', ${row}: 'erfunden' }, { name: 'Ohne', ${row}: '' }]`;
    const { html } = await answered(t, product, list, drawingOf(list, `[boote]="${items}"`));
    const given = JSON.parse(/\[boote\]="([^"]*)"/u.exec(html)[1].replaceAll('&quot;', '"').replaceAll('&#123;', '{'));
    assert.deepEqual(
      given.map((one) => one[row]),
      [second[row], first[row], ''],
    );
  });

  test(`${name}: a component without a place loses only the picture the product does not have`, async (t) => {
    const { html } = await answered(t, product, 'lose', drawingOf('lose', `${text}="Frei" ${image}="erfunden"`));
    assert.equal(html, drawingOf('lose', `${text}="Frei" ${image}=""`));
    const left = drawingOf('lose', `${text}="Frei"`);
    assert.equal((await answered(t, product, 'lose', left)).html, left);
  });
}
