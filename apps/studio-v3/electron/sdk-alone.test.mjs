import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { designTemplateTransform } from '../design-source-fence.mts';
import { elementsAtPath } from '../src/canvas/source-place.ts';
import { splitPartsIn } from './bausteine.mjs';
import { startStateOf } from './product-state.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';

const START = `<header data-section="oben" data-name="Oben" data-shared><button et-button type="button">Los</button></header>
<main><section studio-element-liste data-section="liste" data-name="Liste"></section></main>`;
const FILES = {
  'pages/start/page.html': START,
  'pages/start/page.component.ts': 'export class Seite {}',
  'elements/liste/liste.html': `<div studio-component-karte class="eins"></div><div studio-component-karte class="zwei"></div>
<div class="wege" etMenu><button et-button etMenuTrigger type="button">Mehr</button><ng-template etMenuSurface><et-menu><button et-menu-item type="button">Weg</button></et-menu></ng-template></div>`,
  'elements/liste/liste.component.ts': 'export class Liste {}',
  'components/karte/karte.json': '{ "name": "Karte", "tag": "div" }',
  'components/karte/karte.html': '<p>Text</p><button et-button type="button" variant="outline">Auf</button>',
  'components/karte/karte.component.ts': 'export class Karte {}',
};
const FURTHER = {
  'pages/zwei/page.json': '{ "free": true, "split": true, "name": "Zwei" }',
  'pages/zwei/content.html':
    '<section data-section="mehr" data-name="Mehr"><button et-button type="button" size="lg">Weiter</button></section>',
  'pages/zwei/content.css': '',
};

const productOf = async (t, files = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-sdk-alone-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const product = join(root, '.ethlete', 'design', 'produkt-a');
  await writeSplitPage(product, { ...FILES, ...files });

  return product;
};

/** The page as the canvas draws it, each Baustein inside its host and every template closed. */
const drawnOf = async (product, page = 'pages/start/page.html') => {
  const { document } = new JSDOM('').window;
  const fill = async (element, file) => {
    const path = join(product, file);
    element.innerHTML = designTemplateTransform(await readFile(path, 'utf8'), path);
    for (const template of element.querySelectorAll('ng-template')) template.remove();
    for (const host of [...element.querySelectorAll('*')]) {
      for (const { name } of host.attributes) {
        const [, kind, id] = /^studio-(element|component)-(.+)$/u.exec(name) ?? [];
        if (id) await fill(host, `${kind}s/${id}/${id}.html`);
      }
    }
  };
  await fill(document.body, page);

  return document.body;
};

const placesIn = (product, html = START) =>
  Object.fromEntries(splitPartsIn(product, 'start', html).sdkParts.map(({ id, places }) => [id, places]));

test('each place leads to its own element, also inside a component used twice', async (t) => {
  const product = await productOf(t);
  const body = await drawnOf(product);
  const found = placesIn(product).button.map(({ path }) => elementsAtPath(body, path));
  assert.deepEqual(
    found.map((elements) => elements.map((element) => [element.textContent, element.parentElement.className])),
    [[['Los', '']], [['Auf', 'eins']], [['Auf', 'zwei']], [['Mehr', 'wege']]],
  );
  assert.deepEqual(elementsAtPath(body, []), []);
});

test('a part in a closed template leads to the element that opens it', async (t) => {
  const product = await productOf(t);
  const body = await drawnOf(product);
  const { menu } = placesIn(product);
  assert.deepEqual(
    menu.map(({ kind }) => kind),
    ['MenuComponent'],
  );
  for (const { path, openers } of menu) {
    assert.deepEqual(elementsAtPath(body, path), []);
    assert.deepEqual(
      openers.map((opener) => elementsAtPath(body, opener).map(({ className }) => className)),
      [['wege']],
    );
  }
});

test('the openers go on through a component, the nearest first, and a template without one has none', async (t) => {
  const inner =
    '<div class="innen" etMenu><ng-template etMenuSurface><button et-button type="button">Tief</button></ng-template></div>';
  const product = await productOf(t, {
    'elements/liste/liste.html':
      '<div class="aussen" etMenu><ng-template etMenuSurface><div studio-component-karte></div></ng-template></div><ng-template etMenuSurface><button et-button type="button">Lose</button></ng-template><ng-template #frei><button et-button type="button">Frei</button></ng-template>',
    'components/karte/karte.html': inner,
  });
  const places = placesIn(product).button;
  const filesOf = (path) => path.map(({ file }) => file.split('/').at(-1));
  assert.deepEqual(
    places.map(({ openers }) => openers?.map(filesOf)),
    [
      undefined,
      [
        ['page.html', 'liste.html', 'karte.html'],
        ['page.html', 'liste.html'],
      ],
      undefined,
      undefined,
    ],
  );
});

test('the places of a page Studio writes itself lead to its elements, and no file ever holds a mark', async (t) => {
  const product = await productOf(t, FURTHER);
  const project = join(product, '../../..');
  const { pages } = await startStateOf(product);
  const { page } = pages.find(({ id }) => id === 'zwei');
  const body = await drawnOf(product, 'pages/zwei/page.html');
  const { places } = page.sdkParts.find(({ id }) => id === 'button');
  assert.deepEqual(
    places.map(({ path }) => elementsAtPath(body, path).map(({ textContent }) => textContent)),
    [['Los'], ['Weiter']],
  );
  for (const entry of await readdir(project, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    assert.doesNotMatch(await readFile(join(entry.parentPath, entry.name), 'utf8'), /data-studio-at/u, entry.name);
  }
});

test('a class nested in a use of its own part is no use of its own, one that stands alone stays', async (t) => {
  const html = `<main><section data-section="wahl">
<et-segmented-button-group><div><et-segmented-button value="a">Eins</et-segmented-button></div>@for (one of viele; track one) {<et-segmented-button value="b">Zwei</et-segmented-button>}<button et-button type="button">Fremd</button></et-segmented-button-group>
<et-segmented-button value="c">Allein</et-segmented-button>
<et-accordion-group><div studio-component-karte></div></et-accordion-group>
<div studio-component-karte></div>
</section></main>`;
  const product = await productOf(t, {
    'components/karte/karte.html': '<et-accordion label="Frage"><p>Text</p></et-accordion>',
  });
  const usesOf = (id) =>
    placesIn(product, html)[id].map(({ kind, path }) => [kind, path.map(({ file }) => file.split('/').at(-1))]);
  assert.deepEqual(usesOf('forms/selection-list/segmented-button-group'), [
    ['SegmentedButtonGroupComponent', ['page.html']],
    ['SegmentedButtonComponent', ['page.html']],
  ]);
  assert.deepEqual(usesOf('accordion'), [
    ['AccordionGroupComponent', ['page.html']],
    ['AccordionComponent', ['page.html', 'karte.html']],
  ]);
  assert.deepEqual(usesOf('button'), [['ButtonComponent', ['page.html']]]);
});
