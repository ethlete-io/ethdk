import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { freeImagesOf, withDataRowsOf } from '../src/app/free-section.ts';
import { dataSetOf, writeDataRows } from './data-sets.mjs';
import { writeSplitSections } from './fixtures/split-parts-page.mjs';
import { designRefusalsOf } from './design-refusals.mjs';
import { swapImage } from './images.mjs';
import { freePageErrorsOf, freePageTreeOf } from './page.mjs';
import { startStateOf } from './product-state.mjs';

const root = mkdtempSync(join(tmpdir(), 'studio-v3-row-images-'));
after(() => rmSync(root, { recursive: true, force: true }));

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const TITLES = {
  name: 'Neu hinzugefügt',
  fields: { titel: 'Titel', poster: 'Poster' },
  images: ['poster'],
  rows: [
    { titel: 'Kleine Riesen', poster: 'poster-kleine-riesen' },
    { titel: 'Sturmflut 1962', poster: 'poster-sturmflut-1962' },
    { titel: 'Das Archiv', poster: '' },
  ],
};
const ROW =
  '<ul class="row">@for (one of neu(); track one.titel) {<li class="card"><studio-media kind="image" [asset]="one.poster" purpose="Poster" aspect="2:3" label="Poster des Titels" class="poster"></studio-media><h3>{{ one.titel }}</h3></li>}</ul>';

const errorsOf = (html) => freePageErrorsOf(html).join('\n');

const splitProduct = (name, data = TITLES) => {
  const folder = join(root, name);
  writeSplitSections(folder, [{ id: 'neu', name: 'Neu hinzugefügt', html: ROW, css: '' }]);
  mkdirSync(join(folder, 'data'), { recursive: true });
  writeFileSync(join(folder, 'data', 'neu.json'), json(data));

  return folder;
};

test('an image inside a loop takes its asset id from the row, so every row shows its own picture', () => {
  const tree = withDataRowsOf(freePageTreeOf(ROW), { neu: TITLES.rows });

  assert.deepEqual(
    freeImagesOf(tree).map((image) => [image.asset, image.purpose, image.aspect]),
    [
      ['poster-kleine-riesen', 'Poster', '2:3'],
      ['poster-sturmflut-1962', 'Poster', '2:3'],
    ],
  );
  const media = [];
  const walk = (nodes) =>
    nodes.forEach((node) => (node.kind === 'media' ? media.push(node) : walk(node.children ?? [])));
  walk(tree);
  assert.deepEqual(
    media.map((node) => node.asset ?? null),
    ['poster-kleine-riesen', 'poster-sturmflut-1962', null],
  );
});

test('a row image is refused outside a repeat, next to an asset, on a video or with a bad field name', () => {
  assert.match(
    designRefusalsOf(
      '<studio-media kind="image" field="poster" purpose="Poster" aspect="2:3"></studio-media>',
      'v.html',
    ).join('\n'),
    /field="poster"> steht nur in einem <studio-repeat>/,
  );
  assert.match(
    errorsOf(
      '<studio-repeat set="neu"><studio-field name="titel"></studio-field><studio-media kind="image" asset="a" field="poster" purpose="Poster" aspect="2:3"></studio-media></studio-repeat>',
    ),
    /"asset" oder "field", nicht beides/,
  );
  assert.match(
    errorsOf('<studio-media kind="video" field="clip"></studio-media>'),
    /"field" gibt es nur bei kind="image"/,
  );
  assert.match(
    errorsOf(
      '<studio-repeat set="neu"><studio-field name="titel"></studio-field><studio-media kind="image" field="das-poster" purpose="Poster" aspect="2:3"></studio-media></studio-repeat>',
    ),
    /field "das-poster" ist kein Feldname/,
  );
});

test('a data set names its image fields, and their rows hold an image id or nothing', () => {
  assert.deepEqual(dataSetOf(json(TITLES), 'neu').images, ['poster']);
  assert.deepEqual(dataSetOf(json({ ...TITLES, images: undefined }), 'neu').images, []);
  assert.throws(() => dataSetOf(json({ ...TITLES, images: ['cover'] }), 'neu'), /Bildfeld "cover" fehlt in "fields"/);
  assert.throws(
    () => dataSetOf(json({ ...TITLES, rows: [{ titel: 'A', poster: 'https://x.y/a.jpg' }] }), 'neu'),
    /Bildfeld "poster" braucht eine Bild-id/,
  );
});

test('Teile lists every row image once with its section, a swap shows the real file only on that row', async () => {
  const folder = splitProduct('swap');
  const state = await startStateOf(folder);

  assert.deepEqual(state.errors, []);
  assert.deepEqual(
    state.images.map((image) => [image.id, image.purpose, image.aspect, image.file, image.uses[0].sectionId]),
    [
      ['poster-kleine-riesen', 'Poster', '2:3', null, 'neu'],
      ['poster-sturmflut-1962', 'Poster', '2:3', null, 'neu'],
    ],
  );

  await swapImage(folder, {
    id: 'poster-sturmflut-1962',
    name: 'sturmflut.png',
    bytes: PNG,
    pages: state.pages,
    data: state.dataRows,
  });
  const swapped = await startStateOf(folder);
  assert.deepEqual(Object.keys(swapped.imageUrls), ['poster-sturmflut-1962']);
  assert.equal(
    swapped.images.find((image) => image.id === 'poster-sturmflut-1962').file,
    'images/poster-sturmflut-1962.png',
  );
  assert.equal(swapped.images.find((image) => image.id === 'poster-kleine-riesen').file, null);
});

test('a row image over a field the data set does not list under images is reported', async () => {
  const state = await startStateOf(splitProduct('undeclared', { ...TITLES, images: undefined, rows: [] }));

  assert.ok(
    state.errors.some((error) =>
      /zeigt das Feld "poster" als Bild, data\/neu\.json führt es nicht unter "images"/.test(error),
    ),
    state.errors.join('\n'),
  );
});

test('editing the rows keeps the image fields and checks their ids', async () => {
  const folder = splitProduct('edit');
  await writeDataRows(folder, { id: 'neu', rows: [{ titel: 'Funkstille', poster: 'poster-funkstille' }] });

  const stored = JSON.parse(readFileSync(join(folder, 'data', 'neu.json'), 'utf8'));
  assert.deepEqual(stored.images, ['poster']);
  await assert.rejects(
    writeDataRows(folder, { id: 'neu', rows: [{ titel: 'X', poster: 'Kein Bild' }] }),
    /braucht eine Bild-id/,
  );
});

test('the agent prompt asks for a row image by field for titles, posters and covers', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');

  assert.match(prompt, /\[asset\]="one\.<Bildfeld>"/);
  assert.match(prompt, /"images": \["<Bildfeld>"\]/);
});

test('title art keeps its whole picture with fit="contain", other fits are refused', () => {
  const art =
    '@for (one of neu(); track $index) {<studio-media kind="image" [asset]="one.titelart" fit="contain" purpose="Titel-Art" aspect="3:1" label="Titel-Art"></studio-media>{{ one.titel }}}';
  const tree = withDataRowsOf(freePageTreeOf(art), { neu: [{ titelart: 'titelart-kleine-riesen' }] });

  assert.deepEqual(freeImagesOf(tree), [
    { asset: 'titelart-kleine-riesen', purpose: 'Titel-Art', aspect: '3:1', label: 'Titel-Art', fit: 'contain' },
  ]);
  assert.equal(freeImagesOf(withDataRowsOf(freePageTreeOf(ROW), { neu: TITLES.rows }))[0].fit, undefined);
  assert.match(
    errorsOf('<studio-media kind="image" asset="a" fit="fill" purpose="Logo" aspect="3:1"></studio-media>'),
    /fit "fill" gibt es nicht/,
  );
  assert.match(
    errorsOf('<studio-media kind="video" fit="contain"></studio-media>'),
    /"fit" gibt es nur bei kind="image"/,
  );
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');
  assert.match(prompt, /Transparent artwork .* is never cropped: write\s+it with `fit="contain"`/u);
});

const SHOP = {
  name: 'Sortiment',
  fields: { name: 'Name', foto: 'Foto', siegel: 'Siegel' },
  images: ['foto', 'siegel'],
  rows: [
    { name: 'Eichenbrett', foto: 'foto-eichenbrett', siegel: 'siegel-eiche' },
    { name: 'Nussschale', foto: 'foto-nussschale', siegel: 'siegel-nuss' },
  ],
};
const BADGE =
  '<studio-media kind="image" [asset]="bild()" [label]="titel()" purpose="Siegel" aspect="1:1"></studio-media>';
const CARD =
  '<studio-media kind="image" [asset]="bild()" purpose="Foto" aspect="4:3" label="Foto"></studio-media><h3 title="{{ titel() }}">{{ titel() }}</h3><div studio-component-siegel [bild]="siegel()" [titel]="titel()"></div>';

const shopProduct = (name, html, data = SHOP) => {
  const folder = join(root, name);
  writeSplitSections(folder, [{ id: 'sortiment', name: 'Sortiment', html, css: '' }]);
  for (const [id, markup] of [
    ['karte', CARD],
    ['siegel', BADGE],
  ]) {
    mkdirSync(join(folder, 'components', id), { recursive: true });
    writeFileSync(join(folder, 'components', id, `${id}.html`), markup);
  }
  mkdirSync(join(folder, 'data'), { recursive: true });
  writeFileSync(join(folder, 'data', 'sortiment.json'), json(data));

  return folder;
};

const PLACE = '<li studio-component-karte [bild]="one.foto" [titel]="one.name" [siegel]="one.siegel"></li>';

for (const [kind, html] of [
  ['a @for row', `<ul>@for (one of sortiment(); track one.name) {${PLACE}}</ul>`],
  [
    'a carousel row',
    `<div><et-carousel><ng-template [etCarouselSlide]="sortiment()" let-one>${PLACE}</ng-template></et-carousel></div>`,
  ],
]) {
  test(`a row value handed into a component, also through two, counts like a read in ${kind}`, async () => {
    const folder = shopProduct(`handed-${kind.split(' ')[1]}`, html);
    const state = await startStateOf(folder);

    assert.deepEqual(state.errors, []);
    assert.deepEqual(state.images.map((image) => image.id).sort(), [
      'foto-eichenbrett',
      'foto-nussschale',
      'siegel-eiche',
      'siegel-nuss',
    ]);
    assert.deepEqual(
      state.dataSets[0].uses.map((use) => use.sectionId),
      ['sortiment'],
    );

    const lacking = await startStateOf(
      shopProduct(`lacking-${kind.split(' ')[1]}`, html, {
        ...SHOP,
        fields: { foto: 'Foto', siegel: 'Siegel' },
        images: ['foto'],
        rows: [],
      }),
    );
    assert.match(lacking.errors.join('\n'), /liest das Feld "name"/u);
    assert.match(lacking.errors.join('\n'), /zeigt das Feld "siegel" als Bild/u);
  });
}
