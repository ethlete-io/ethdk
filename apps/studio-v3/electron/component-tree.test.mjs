import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  componentPlacesOf,
  componentTreeOf,
  flatComponentRowsOf,
  sdkPartIdOf,
  usedRowsOf,
} from '../src/app/component-tree.ts';
import { startStateOf } from './product-state.mjs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { splitPartsIn } from './bausteine.mjs';
import { sdkDrawingsOf } from './sdk-drawings.mjs';
import { splitOf as splitPageOf } from './split-start-page.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';

const splitOf = async (t, files) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-bausteine-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const product = join(root, '.ethlete', 'design', 'produkt-a');
  await writeSplitPage(product, files);

  return { product };
};

const inProduct = (id) => ({ kind: 'product', id });
const inSdk = (id) => ({ kind: 'sdk', id });
const pageOf = (id, name, page) => ({ id, name, page });
const component = (id, more = {}) => ({
  id,
  name: id.toUpperCase(),
  pages: ['start'],
  chains: [[]],
  ...more,
});
const drawnOf = (rows) => rows.map(({ label, note, children }) => [label, note, drawnOf(children)]);

test('a component on two pages is one row with the count of its pages, one on a single page names it', () => {
  const both = component('a', { pages: ['start', 'zwei'] });
  const rows = componentTreeOf([
    pageOf('start', 'Eins', { components: [both, component('b')] }),
    pageOf('zwei', 'Zwei', { components: [both] }),
  ]);
  assert.deepEqual(drawnOf(rows), [
    ['A', '2 Seiten', []],
    ['B', 'Eins', []],
  ]);
});

test('a component inside two others has one row at the top, one inside a single other stands below it', () => {
  const inner = component('c', { chains: [[inProduct('a')], [inProduct('b')]] });
  const only = component('d', { chains: [[inProduct('b')]] });
  const rows = componentTreeOf([
    pageOf('start', 'Eins', { components: [component('a'), component('b'), inner, only] }),
  ]);
  assert.deepEqual(drawnOf(rows), [
    ['A', undefined, []],
    ['B', undefined, [['D', undefined, []]]],
    ['C', undefined, []],
  ]);
});

test('a product without components has no row', () => {
  assert.deepEqual(componentTreeOf([pageOf('start', 'Eins', { components: [] }), pageOf('zwei', 'Zwei', null)]), []);
});

test('the state of a page says what its components stand in and which SDK parts it uses, an unused component is none', async (t) => {
  const { product } = await splitOf(t, {
    'elements/liste/liste.html':
      '<div studio-component-karte name="Eins"></div><a et-button href="#">Los</a><i etIcon="x"></i>',
    'components/karte/karte.html': '<p studio-component-punkt></p><button et-button type="button">Mehr</button>',
    'components/punkt/punkt.html': '<b></b>',
    'components/rest/rest.html': '<b></b>',
  });
  const { page } = await startStateOf(product);
  assert.deepEqual(
    page.components.map(({ id, chains }) => [id, chains]),
    [
      ['karte', [[]]],
      ['punkt', [[inProduct('karte')]]],
    ],
  );
  assert.deepEqual(
    page.sdkParts.map(({ id, name, places, chains }) => [
      id,
      name,
      chains,
      places.map(({ section, component }) => [section, component]),
    ]),
    [
      [
        'button',
        'Button',
        [[inProduct('karte')], []],
        [
          ['liste', 'karte'],
          ['liste', null],
        ],
      ],
    ],
  );
});

const NESTED = [
  {
    name: 'craftsman, a form',
    page: `<section data-section="anfrage"><form>
      <et-form-field><et-input /></et-form-field>
      <et-form-field><div studio-component-hinweis></div></et-form-field>
      <button et-button type="button">Senden</button><div studio-component-termin></div>
    </form></section>`,
    components: {
      hinweis: '<b>Bitte mit Maßen</b>',
      termin:
        '<h3>Termin</h3><et-form-field><et-select></et-select></et-form-field><button et-button type="button">Wählen</button>',
    },
    rows: [
      ['HINWEIS', []],
      ['TERMIN', []],
      ['Button', []],
      [
        'Form field',
        [
          ['Input', []],
          ['Select', []],
        ],
      ],
    ],
  },
  {
    name: 'club, a list that scrolls',
    page: `<section data-section="spiele"><et-scrollable><article studio-component-spiel></article></et-scrollable></section>
      <section data-section="oben"><article studio-component-spiel></article></section>`,
    components: {
      spiel: '<h3>Heim</h3><p studio-component-ort></p>',
      ort: '<a et-button href="#">Karte</a>',
    },
    rows: [
      ['SPIEL', [['ORT', [['Button', []]]]]],
      ['Scrollable', []],
    ],
  },
];
const namesOf = (rows) => rows.map(({ label, children }) => [label.toUpperCase(), namesOf(children)]);
const upper = (rows) => rows.map(([label, children]) => [label.toUpperCase(), upper(children)]);

for (const { name, page: html, components, rows: wanted } of NESTED) {
  test(`${name}: each part has one row, below another only where it is used nowhere else, no component below an SDK part`, async (t) => {
    const { product } = await splitOf(
      t,
      Object.fromEntries(Object.entries(components).map(([id, text]) => [`components/${id}/${id}.html`, text])),
    );
    const rows = componentTreeOf([pageOf('start', 'Eins', splitPartsIn(product, 'start', html))]);
    assert.deepEqual(namesOf(rows), upper(wanted));
    const flat = flatComponentRowsOf(rows);
    const byValue = new Map(flat.map((row) => [row.value, row]));
    assert.equal(byValue.size, flat.length);
    for (const row of flat) for (const value of row.around) assert.ok(byValue.has(value), value);
    const names = flat.map(({ label }) => label);
    assert.deepEqual(names, [...new Set(names)]);
    assert.equal(sdkPartIdOf(flat.find(({ label }) => label === 'Button').value), 'button');
  });
}

test('a part another part holds on one page only stands at the top, also when that part is somewhere else on the next page', () => {
  const page = (more) => ({
    components: [],
    sdkParts: more.map(([id, chains]) => ({ id, name: id, places: [], chains })),
  });
  const rows = componentTreeOf([
    pageOf(
      'start',
      'Eins',
      page([
        ['feld', [[]]],
        ['text', [[inSdk('feld')]]],
      ]),
    ),
    pageOf(
      'zwei',
      'Zwei',
      page([
        ['tafel', [[]]],
        ['feld', [[inSdk('tafel')]]],
        ['wahl', [[inSdk('tafel'), inSdk('feld')]]],
      ]),
    ),
  ]);
  assert.deepEqual(namesOf(rows), [
    [
      'FELD',
      [
        ['TEXT', []],
        ['WAHL', []],
      ],
    ],
    ['TAFEL', []],
  ]);
});

const partOf = (pages) => componentTreeOf(pages).find(({ value }) => value === 'sdk-teil:button');
const button = (input, content) => `<button et-button ${input}>${content}</button>`;

const filesOfFixture = async (fixture) => {
  const base = `./fixtures/split-pages/${fixture}/pages/start/layouts-round-1/seite.`;
  const read = (suffix) => readFile(new URL(base + suffix, import.meta.url), 'utf8');
  const { files } = splitPageOf({
    html: await read('html'),
    css: await read('css'),
    source: await read('component.ts'),
  });

  return files;
};

const writeFiles = async (dir, files) => {
  for (const [file, text] of Object.entries(files)) {
    const target = join(dir, file);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, text);
  }
};

for (const fixture of ['tischlerei', 'lagerleitstand']) {
  test(`${fixture}: SDK settings group by actual inputs and keep each page, component and loop place`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-sdk-orte-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const files = await filesOfFixture(fixture);
    const nested = button('[variant]="ton()"', 'Drei');
    const unresolved = button('[variant]="ton()" [pressed]="wahl()"', 'Fünf');
    const otherSource = button('[variant]="ton()" [pressed]="wahl()"', 'Sechs');
    await writeFiles(dir, {
      ...files,
      'components/probe/probe.html': nested,
      'components/probe/probe.component.ts': 'export class Probe { ton = input.required<string>(); }',
      'components/offen/offen.html': unresolved + otherSource,
      'components/offen/offen.component.ts': 'export class Offen { ton = input.required<string>(); }',
    });
    const start = `${files['pages/start/page.html']}
      <section data-section="probe">
        ${button('class="a" variant="outline"', 'Eins')}
        ${button(`[variant]="'outline'" class="b"`, 'Zwei')}
        <div studio-component-probe ton="outline"></div><div studio-component-probe [ton]="'outline'"></div>
        <div studio-component-offen ton="outline"></div><div studio-component-offen ton="outline"></div>
        <div studio-component-offen ton="tonal"></div>
        @for (one of [1, 2, 3]; track one) {
          ${button('variant="tonal"', '{{ one }}')}
        } @empty { ${button('variant="outline"', 'Leer')} }
        <div data-only="phone">${button('variant="tonal"', 'Mobil')}</div>
      </section>`;
    const next = `<section data-section="probe">${button('variant="outline"', 'Vier')}</section>`;
    const sdkPreviews = new Set();
    const row = partOf([
      pageOf('start', 'Eins', splitPartsIn(dir, 'start', start, { sdkPreviews })),
      pageOf('zwei', 'Zwei', splitPartsIn(dir, 'zwei', next, { sdkPreviews })),
    ]);

    assert.deepEqual(row.pages, ['start', 'zwei']);
    assert.equal(row.note, '2 Seiten');
    const [outline, tonal] = row.uses.filter(({ isResolved }) => isResolved);
    const unresolvedUses = row.uses.filter(({ isResolved }) => !isResolved);
    assert.equal(outline.isResolved, true);
    assert.deepEqual(
      unresolvedUses.map(({ isResolved, places }) => [isResolved, places.length]),
      [
        [false, 2],
        [false, 2],
        [false, 1],
        [false, 1],
      ],
    );
    assert.deepEqual(unresolvedUses[0].preview.inputs, [
      { name: 'variant', value: 'outline' },
      { name: 'pressed', expression: 'wahl()' },
    ]);
    assert.equal(outline.preview.markup, button('class="a" variant="outline"', 'Eins'));
    assert.equal(outline.places.length, 5);
    assert.deepEqual(
      outline.places.map(({ pageId, section, component }) => [pageId, section, component]),
      [
        ['start', 'probe', null],
        ['start', 'probe', null],
        ['start', 'probe', 'probe'],
        ['start', 'probe', 'probe'],
        ['zwei', 'probe', null],
      ],
    );
    const [, , first, second] = outline.places;
    assert.deepEqual(first.path.at(-1), second.path.at(-1));
    assert.notDeepEqual(first.path, second.path);
    assert.deepEqual(first.inputs, [{ name: 'variant', value: 'outline' }]);
    assert.equal(outline.places.filter(({ markup }) => markup !== undefined).length, 1);
    assert.deepEqual(
      unresolvedUses.map(({ places }) => places.filter(({ markup }) => markup !== undefined).length),
      [1, 1, 1, 1],
    );
    assert.deepEqual(
      tonal.places.map(({ count, only }) => [count, only]),
      [
        [3, null],
        [1, 'phone'],
      ],
    );
    assert.ok(tonal.places[0].markup.includes('{{ one }}'));
    assert.equal(row.places.filter(({ section }) => section === 'probe').length, 13);
    assert.equal(row.uses.flatMap(({ places }) => places).length, row.places.length);
  });
}

for (const [name, { inside, outside, words }] of Object.entries({
  tischlerei: {
    inside: `<et-scrollable>${button('size="lg"', 'Maße')}${button('size="lg"', 'Holzarten')}</et-scrollable>`,
    outside: [button('size="lg"', 'Anfragen'), button('size="lg"', 'Anrufen')],
    words: 'Anfragen',
  },
  lagerleitstand: {
    inside: '<et-scrollable><a et-button href="/tor">Tor 4</a></et-scrollable>',
    outside: ['<a et-button href="/plan">Plan</a>', '<a et-button href="/lkw">Lkw</a>'],
    words: 'Plan',
  },
})) {
  test(`${name}: of equal uses the first outside another SDK component is the one drawn, wherever it stands`, () => {
    const markupsOf = (...pages) => {
      const sdkPreviews = new Set();
      const places = pages.flatMap((html, at) =>
        splitPartsIn('.', `seite-${at}`, html, { split: false, sdkPreviews })
          .sdkParts.filter(({ id }) => id === 'button')
          .flatMap((part) => part.places),
      );

      return { places, markups: places.flatMap(({ markup }) => markup ?? []) };
    };
    const [first] = outside;
    const all = outside.join('');
    for (const pages of [[inside + all], [inside, all]]) {
      const { places, markups } = markupsOf(...pages);
      assert.equal(markups.length, 2);
      assert.equal(markups[1], first);
      const [{ html }] = sdkDrawingsOf(places, []);
      assert.match(
        html,
        new RegExp(`<td[^>]*><span data-use-cell-title>[^<]+</span><(?:a|button) [^>]*>${words}<`, 'u'),
      );
    }
    assert.deepEqual(markupsOf(all + inside).markups, [first]);
  });
}

test('unresolved bindings keep their places and source without claiming matching settings or a repeat count', () => {
  const part = button('[variant]="wahl()"', 'Eins');
  const html = `@for (one of reihen(); track one) { ${part}${part} }`;
  const row = partOf([pageOf('start', 'Eins', splitPartsIn('.', 'start', html))]);
  assert.deepEqual(
    row.uses.map(({ isResolved, places }) => [isResolved, places.length]),
    [
      [false, 1],
      [false, 1],
    ],
  );
  assert.deepEqual(
    row.places.map(({ section, count, inputs }) => [section, count, inputs]),
    [
      ['', null, [{ name: 'variant', expression: 'wahl()' }]],
      ['', null, [{ name: 'variant', expression: 'wahl()' }]],
    ],
  );
});

test('a free page shares settings with the explicit SDK default and keeps the original markup', async (t) => {
  const { product } = await splitOf(t, {
    'pages/start/page.json': '{ "free": true }',
    'pages/start/page.html': `<section data-section="probe">${button('', 'Eins')}${button('variant="filled"', 'Zwei')}</section>`,
  });
  const { pages } = await startStateOf(product);
  const row = partOf(pages);
  assert.equal(row.uses.length, 1);
  assert.deepEqual(
    row.uses[0].places.map(({ count, only }) => [count, only]),
    [
      [1, null],
      [1, null],
    ],
  );
  assert.ok(row.uses[0].preview.markup.includes('Eins'));
});

for (const fixture of ['tischlerei', 'lagerleitstand']) {
  test(`${fixture}: product and SDK places retain their page, source path, repeat count and device`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-used-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const files = await filesOfFixture(fixture);
    const inner = '<i studio-component-button></i>';
    const outer = '<div studio-component-probe></div>';
    const sdk = button('', 'Mehr');
    const start = `<section data-section="probe" data-name="Versuch">
      ${inner.repeat(50)}${outer}${outer}
      @for (one of [1, 2, 3]; track one) { ${inner}${sdk} }
      @for (one of []; track one) { ${inner}${sdk} }
      <div data-only="phone">${inner}${sdk}</div>
    </section>
    ${inner}
    ${files['pages/start/page.html']}`;
    await writeFiles(dir, {
      ...files,
      'pages/start/page.html': start,
      'components/button/button.html': '<b></b>',
      'components/probe/probe.html': '<div studio-element-trager></div>',
      'elements/trager/trager.html': inner + sdk,
      'components/rest/rest.html': '<b></b>',
    });

    const { pages } = await startStateOf(dir);
    const [firstPage] = pages;
    const product = { kind: 'product', id: 'button' };
    const part = { kind: 'sdk', id: 'button' };
    const sourceFile = 'pages/start/page.html';
    const probeFile = 'components/probe/probe.html';
    const elementFile = 'elements/trager/trager.html';
    const first = start.indexOf(inner);
    const parent = start.indexOf(outer);
    const placed = firstPage.page.components.find(({ id }) => id === product.id);
    const places = componentPlacesOf(firstPage.id, placed.places);
    assert.deepEqual(places[0], {
      section: 'probe',
      component: null,
      path: [{ file: sourceFile, offset: first }],
      only: null,
      count: 1,
    });
    const nestedPaths = [
      { file: sourceFile, offset: parent },
      { file: sourceFile, offset: parent + outer.length },
    ].map((at) => [at, { file: probeFile, offset: 0 }, { file: elementFile, offset: 0 }]);
    assert.deepEqual(
      places.filter(({ component }) => component === 'probe').map(({ path }) => path),
      nestedPaths,
    );
    assert.equal(placed.uses, 56);
    const [row, outside] = usedRowsOf(pages, product);
    assert.deepEqual(
      [row.pageId, row.section, row.pageName, row.sectionName, row.count, row.places.length],
      ['start', 'probe', firstPage.name, 'Versuch', 56, 54],
    );
    assert.deepEqual(
      row.places.slice(-2).map(({ count, only }) => [count, only]),
      [
        [3, null],
        [1, 'phone'],
      ],
    );
    assert.deepEqual([outside.section, outside.pageName, outside.count], ['', firstPage.name, 1]);
    assert.equal(usedRowsOf(pages, { kind: 'product', id: 'rest' }).length, 0);
    assert.equal(usedRowsOf(pages, { kind: 'sdk', id: 'unknown' }).length, 0);

    const next = `<section data-section="probe">${outer}</section>@for (one of reihen(); track one) { ${inner}${sdk} }`;
    const morePages = [
      ...pages,
      pageOf('zwei', 'Zwei', { ...splitPartsIn(dir, 'zwei', next), sections: [{ id: 'probe', name: 'Versuch' }] }),
    ];
    const rows = usedRowsOf(morePages, product);
    assert.deepEqual(
      rows.map(({ pageId, section, pageName, sectionName, count }) => [pageId, section, pageName, sectionName, count]),
      [
        ['start', 'probe', firstPage.name, 'Versuch', 56],
        ['start', '', firstPage.name, '', 1],
        ['zwei', 'probe', 'Zwei', 'Versuch', 1],
        ['zwei', '', 'Zwei', '', null],
      ],
    );
    assert.deepEqual(rows[2].places[0].path, [
      { file: 'pages/zwei/page.html', offset: next.indexOf(outer) },
      { file: probeFile, offset: 0 },
      { file: elementFile, offset: 0 },
    ]);
    const sdkRows = usedRowsOf(morePages, part);
    assert.deepEqual(
      sdkRows
        .filter(({ section }) => section === 'probe')
        .map(({ pageId, count, places }) => [pageId, count, places.length]),
      [
        ['start', 6, 4],
        ['zwei', 1, 1],
      ],
    );
    assert.deepEqual(
      sdkRows.find(({ pageId, section }) => pageId === 'zwei' && !section).places.map(({ count }) => count),
      [null],
    );
  });
}
