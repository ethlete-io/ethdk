import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { pagesWithBausteine } from './bausteine.mjs';
import { withoutDesignReloads } from '../design-components.vite.mts';
import { designSourceRefusalOf } from '../design-source-fence.mts';
import { explorerOf, useLabelOf } from '../src/app/explorer-tree.ts';
import { PRODUCTS, writeSplitPage } from './fixtures/split-page.mjs';
import { swapImage } from './images.mjs';
import { startStateOf } from './product-state.mjs';
import { splitOf as splitPageOf } from './split-start-page.mjs';

const splitOf = async (t, files) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-bausteine-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const product = join(root, '.ethlete', 'design', 'produkt-a');
  await writeSplitPage(product, files);

  return { product, component: async () => (await startStateOf(product)).page.component };
};

test('a split page and its Bausteine get heads that import each other through the fence, stable on a second read', async (t) => {
  const { product, component } = await splitOf(t);
  assert.equal((await component()).error, undefined);
  const files = [
    'pages/start/page.component.ts',
    'elements/liste/liste.component.ts',
    'components/karte/karte.component.ts',
  ];
  const read = () => Promise.all(files.map((file) => readFile(join(product, file), 'utf8')));
  const sources = await read();
  const [page, liste, karte] = sources;
  assert.match(page, /import \{ DesignProduktAElementListe \} from '\.\.\/\.\.\/elements\/liste\/liste\.component';/u);
  assert.match(page, /imports: \[DesignProduktAElementListe\]/u);
  assert.match(liste, /selector: 'section\[studio-element-liste\]'/u);
  assert.match(
    liste,
    /import \{ DesignProduktAComponentKarte \} from '\.\.\/\.\.\/components\/karte\/karte\.component';/u,
  );
  assert.match(karte, /selector: 'li\[studio-component-karte\]'/u);
  assert.match(karte, /export class DesignProduktAComponentKarte \{ public name = input/u);
  for (const [at, file] of files.entries()) assert.equal(designSourceRefusalOf(sources[at], join(product, file)), null);
  await component();
  assert.deepEqual(await read(), sources);
});

test('a missing Baustein, a wrong tag and a Baustein in itself are refused with their file', async (t) => {
  const cases = [
    [
      { 'pages/start/page.html': '<nav studio-element-fehlt data-section="a"></nav>' },
      /fehlt der Baustein elements\/fehlt/u,
    ],
    [{ 'pages/start/page.html': '<nav studio-element-liste data-section="a"></nav>' }, /steht nur auf <section>/u],
    [{ 'components/karte/karte.html': '<li studio-component-karte></li>' }, /karte\.html: .*enthält sich selbst/u],
    [{ 'components/karte/karte.html': '<et-buton></et-buton>' }, /karte\.html: <et-buton> ist kein SDK-Element/u],
  ];
  for (const [files, expected] of cases) {
    const { component } = await splitOf(t, files);
    assert.match((await component())?.error ?? '', expected);
  }
});

test('a failed template update of a Baustein names the page that imports it, so its frames mount again', () => {
  const listeners = {};
  const sent = [];
  const page = { file: '/p/.ethlete/design/x/pages/start/page.component.ts', importers: new Set() };
  const file = '/p/.ethlete/design/x/components/karte/karte.component.ts';
  const module = { file, importers: new Set([page]) };
  const angular = {
    name: 'angular',
    handleHotUpdate: () => undefined,
    configureServer: (server) => server.ws.on('angular:invalidate', () => undefined),
  };
  withoutDesignReloads([angular]);
  angular.configureServer({
    config: { logger: { warn: () => undefined } },
    middlewares: { use: () => undefined },
    ws: { on: (event, listener) => (listeners[event] = listener) },
    environments: {
      client: {
        moduleGraph: { getModulesByFile: () => new Set([module]), invalidateModule: () => undefined },
        hot: { send: (message) => sent.push(message) },
      },
    },
  });
  listeners['angular:invalidate']({ id: encodeURIComponent(`${file}@Karte`) });
  assert.deepEqual(sent[0].data.importers, [page.file]);
});

const withStudioParts = (files) => ({
  ...Object.fromEntries(
    Object.entries(files).map(([path, text]) => [
      path,
      text.replace(/<button et-button [^>]*>(\w+)<\/button>/gu, '<studio-part ref="knopf">$1</studio-part>'),
    ]),
  ),
  'parts.json': JSON.stringify({ parts: { knopf: { kind: 'button', appearance: { variant: 'filled' } } } }),
});

for (const { name, files, whole, split } of PRODUCTS) {
  test(`${name}: the part records of a split page read as before the split`, async (t) => {
    const partsOf = async (page) =>
      (await startStateOf((await splitOf(t, withStudioParts({ ...files, ...page }))).product)).parts;
    const before = await partsOf(whole);

    assert.equal(before[0].usedBy.length, 1);
    assert.deepEqual(await partsOf(split), before);
  });
}

for (const { name, image, files, whole, split } of PRODUCTS) {
  test(`${name}: images and data sets of a split page read as before the split, uses named by section, and an image of a Baustein swaps`, async (t) => {
    const stateOf = async (page) => {
      const { product } = await splitOf(t, { ...files, ...page });

      return { product, state: await startStateOf(product) };
    };
    const withoutUses = (list) => list.map((entry) => ({ ...entry, uses: undefined }));
    const readOf = ({ images, dataSets, errors }) => ({
      images: withoutUses(images),
      dataSets: withoutUses(dataSets),
      errors,
    });
    const labelsOf = (list) => [...new Set(list.flatMap(({ uses }) => uses.map(useLabelOf)))];
    const before = await stateOf(whole);
    const after = await stateOf(split);
    assert.deepEqual(readOf(after.state), readOf(before.state));
    assert.deepEqual(labelsOf([...before.state.images, ...before.state.dataSets]), ['Seite Startseite']);
    assert.deepEqual(labelsOf([...after.state.images, ...after.state.dataSets]), [
      `Startseite · ${after.state.page.sections[0].name}`,
    ]);
    assert.equal(after.state.page.component.error, undefined);
    assert.equal(after.state.page.free.html, split['pages/start/page.html']);
    const { pages, dataRows } = after.state;
    const file = await swapImage(after.product, {
      id: image,
      name: 'neu.png',
      bytes: Buffer.from('bild'),
      pages,
      data: dataRows,
    });
    assert.equal(file, `images/${image}.png`);
    const swapped = await startStateOf(after.product);
    assert.equal(swapped.images.find((entry) => entry.id === image).file, file);
  });
}

const bausteinRowsOf = async (product) => {
  const { page, pages } = await startStateOf(product);
  const [, , seiten] = explorerOf('startseite', { page, pages });
  const rowOf = ({ name, note, children }) => [name, note, ...(children ? [children.map(rowOf)] : [])];
  const { sections, elements, components = [] } = seiten.nodes[0];

  return { sections, elements: elements.map(rowOf), components: components.map(rowOf) };
};

test('the explorer lists the Bausteine of a split page with their use count', async (t) => {
  const expected = { shop: ['Regal', [['Kachel', '1×']]], club: ['Kalender', [['Kachel', '1×']]] };
  for (const { name, files, split } of PRODUCTS) {
    const { product } = await splitOf(t, { ...files, ...split });
    const [element, children] = expected[name];
    assert.deepEqual(await bausteinRowsOf(product), {
      sections: [],
      elements: [[element, undefined, children]],
      components: [],
    });
  }
});

test('a use count multiplies through nested Bausteine, and a repeated place is one place', async (t) => {
  const { product } = await splitOf(t, {
    'elements/liste/liste.html':
      '<ul>@for (name of namen; track name) {<li studio-component-karte [name]="name"></li>}</ul><ul><li *ngIf="true" studio-component-karte name="Drei"></li></ul>',
    'components/karte/karte.html': '<i studio-component-punkt></i><i studio-component-punkt></i>',
    'components/punkt/punkt.json': '{ "name": "Punkt", "tag": "i" }',
    'components/punkt/punkt.html': '<b></b>',
  });
  assert.deepEqual(await bausteinRowsOf(product), {
    sections: [],
    elements: [['Liste', undefined]],
    components: [
      ['Karte', '2×'],
      ['Punkt', '4×'],
    ],
  });
});

test('a component of a split page shows alone on each device where a place of it shows by its nearest data-only', async (t) => {
  const { product } = await splitOf(t, {
    'elements/liste/liste.html':
      '<div data-only="phone"><p studio-component-karte name="Eins"></p><p studio-component-marke></p></div><p data-only="desktop" studio-component-marke></p><p studio-component-knopf data-only="desktop"></p>',
    'components/karte/karte.json': '{ "name": "Karte", "tag": "p" }',
    'components/karte/karte.html': '<i studio-component-punkt></i>',
    'components/punkt/punkt.html': '<b></b>',
    'components/marke/marke.html': '<b></b>',
    'components/knopf/knopf.html': '<b></b>',
  });
  const { page } = await startStateOf(product);
  assert.deepEqual(
    page.components.map(({ id, alone, only }) => [id, alone.desktop, alone.phone, only]),
    [
      ['karte', null, 'studio-component-karte', 'phone'],
      ['knopf', 'studio-component-knopf', null, 'desktop'],
      ['marke', 'studio-component-marke', 'studio-component-marke', undefined],
      ['punkt', null, 'studio-component-punkt', 'phone'],
    ],
  );
});

test('an image a Baustein takes as input, also in rows, is found with its label', async (t) => {
  const media =
    '<studio-media kind="image" [asset]="ASSET" purpose="Cover" aspect="2:3" [label]="titel()"></studio-media>';
  const { product } = await splitOf(t, {
    'components/karte/karte.html': `${media.replace('ASSET', 'bild()')}@for (eintrag of eintraege(); track $index) {${media.replace('ASSET', 'eintrag.bild')}}`,
    'elements/liste/liste.html': `<ul><li studio-component-karte titel="Eins" bild="cover-eins" [eintraege]="[{ bild: 'cover-zwei' }, { bild: 'cover-drei' }]"></li></ul>`,
  });
  const { images } = await startStateOf(product);
  const own = images.filter(({ id }) => /^cover-(?:eins|zwei|drei)$/u.test(id));
  assert.deepEqual(
    own.map(({ id, label }) => [id, label]),
    [
      ['cover-eins', 'Eins'],
      ['cover-zwei', 'Eins'],
      ['cover-drei', 'Eins'],
    ],
  );
});

for (const { name, html, source, given, left } of [
  {
    name: 'shop',
    html: '<b>{{ sorte() }}</b>@if (neu()) {<i>Neu</i>}',
    source: "export class Karte { public sorte = input('Huila'); public neu = input(true); }",
    given: '[sorte]="\'Sidamo\'"',
    left: ['<b>Huila</b><i>Neu</i>', '<b>Sidamo</b><i>Neu</i>'],
  },
  {
    name: 'club',
    html: '<a [title]="ort()">{{ gegner() }}</a>',
    source: "export class Karte { public gegner = input('Nord'); public ort = input('Hafen'); }",
    given: '[gegner]="\'Süd\'"',
    left: ['<a title="Hafen">Nord</a>', '<a title="Hafen">Süd</a>'],
  },
])
  test(`${name}: a place that gives no input shows the default of the Baustein`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'bausteine-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const folder = join(root, 'produkt');
    await writeSplitPage(folder, {
      'components/karte/karte.html': html,
      'components/karte/karte.component.ts': source,
    });
    const free = { html: `<p studio-component-karte></p><p studio-component-karte ${given}></p>`, css: '' };
    const [{ page }] = pagesWithBausteine(folder, [{ id: 'start', page: { free } }]);
    assert.deepEqual(
      [...page.free.html.matchAll(/<p[^>]*>(.*?)<\/p>/gu)].map(([, text]) => text),
      left,
    );
  });

/** The tags that stand in a block of the template, each with the tag around the block. */
const tagsInBlocks = (html) =>
  [...html.matchAll(/<(\w+)[^<>]*>\s*@for \([^{]*\) \{\s*<(\w+)/gu)].map(([, outer, inner]) => `${outer} > ${inner}`);

test('a row, a list item and an option that a block repeats stay in their block when the page is read as one', async (t) => {
  const expected = {
    lagerleitstand: ['nav > button', 'tbody > tr'],
    sportverein: ['div > button', 'tbody > tr', 'ul > li'],
    tischlerei: ['select > option'],
  };
  for (const [name, blocks] of Object.entries(expected)) {
    const base = new URL(`./fixtures/split-pages/${name}/pages/start/layouts-round-1/seite.`, import.meta.url);
    const read = (ending) => readFile(new URL(`${base}${ending}`), 'utf8');
    const { files } = splitPageOf({
      html: await read('html'),
      css: await read('css'),
      source: await read('component.ts'),
    });
    const product = await mkdtemp(join(tmpdir(), 'studio-bausteine-'));
    t.after(() => rm(product, { recursive: true, force: true }));
    for (const [path, text] of Object.entries(files)) {
      await mkdir(dirname(join(product, path)), { recursive: true });
      await writeFile(join(product, path), text);
    }
    const page = { free: { html: files['pages/start/page.html'] } };
    const [whole] = pagesWithBausteine(product, [{ id: 'start', page }], { split: true });
    const found = tagsInBlocks(whole.page.free.html);
    for (const block of blocks) assert.ok(found.includes(block), `${name}: ${block} in ${found}`);
  }
});
