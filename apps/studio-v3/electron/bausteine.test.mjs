import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { withoutDesignReloads } from '../design-components.vite.mts';
import { designSourceRefusalOf } from '../design-source-fence.mts';
import { PRODUCTS, writeSplitPage } from './fixtures/split-page.mjs';
import { swapImage } from './images.mjs';
import { startStateOf } from './product-state.mjs';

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

for (const { name, image, files, whole, split } of PRODUCTS) {
  test(`${name}: parts, images and data sets of a split page read as before the split, and an image of a Baustein swaps`, async (t) => {
    const stateOf = async (page) => {
      const { product } = await splitOf(t, { ...files, ...page });

      return { product, state: await startStateOf(product) };
    };
    const readOf = ({ parts, images, dataSets, errors }) => ({ parts, images, dataSets, errors });
    const before = await stateOf(whole);
    const after = await stateOf(split);
    assert.equal(before.state.parts[0].usedBy.length, 1);
    assert.deepEqual(readOf(after.state), readOf(before.state));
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
