import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startStateOf } from './product-state.mjs';
import { catalogOf, seedImages, slugOf } from './seed-images.mjs';

const root = mkdtempSync(join(tmpdir(), 'studio-v3-seed-images-'));
after(() => rmSync(root, { recursive: true, force: true }));

const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

const TITLES = [
  { title: 'Akte Nord', kind: 'series', genres: ['crime'], rating: 9, addedOn: '2024-01-01', seasonCount: 2 },
  { title: 'Hafenmord', kind: 'movie', genres: ['thriller'], rating: 8, addedOn: '2026-05-01', runtimeMinutes: 112 },
  { title: 'Der Fuchs', kind: 'movie', genres: ['family'], rating: 7, addedOn: '2026-06-01', runtimeMinutes: 88 },
  { title: 'Ohne Logo', kind: 'movie', genres: ['family'], rating: 9.5, addedOn: '2024-01-01', logo: 'mock' },
  { title: 'Sternfahrt', kind: 'movie', genres: ['drama'], rating: 6, addedOn: '2024-01-01', runtimeMinutes: 45 },
];

const catalog = (name) => {
  const dir = join(root, name);
  mkdirSync(join(dir, 'www', 'titles'), { recursive: true });
  mkdirSync(join(dir, 'images'), { recursive: true });
  writeFileSync(join(dir, 'images', 'mocklogo-l.png'), PNG);
  const entries = TITLES.map(({ logo, ...title }) => {
    const slug = slugOf(title.title);
    const entry = {
      ...title,
      year: 2020,
      path: `${title.kind}/${slug}/`,
      poster: `${slug}-k.webp`,
      logo: logo === 'mock' ? 'mocklogo-l.png' : `${slug}-l.png`,
    };
    writeFileSync(join(dir, 'images', `${slug}-k.webp`), WEBP);
    writeFileSync(join(dir, 'images', `${slug}-b.webp`), WEBP);
    writeFileSync(join(dir, 'images', `${slug}-l.png`), PNG);
    writeFileSync(
      join(dir, 'www', 'titles', `${title.kind}-${slug}.json`),
      json({ ...entry, backdrop: `${slug}-b.webp`, overview: `${title.title} erzählt eine Geschichte. Und mehr.` }),
    );

    return entry;
  });
  writeFileSync(join(dir, 'www', 'catalog.json'), json({ generatedAt: 'heute', entries }));

  return dir;
};

const project = (name) => {
  const dir = join(root, name);
  const folder = join(dir, '.ethlete', 'design', 'tomflix');
  mkdirSync(join(folder, 'data'), { recursive: true });
  writeFileSync(join(folder, 'product.json'), json({ name: 'Tomflix' }));
  const set = (id, value) => writeFileSync(join(folder, 'data', `${id}.json`), json(value));
  set('genre-krimi', {
    name: 'Reihe Krimi',
    fields: { titel: 'Titel', art: 'Art', jahr: 'Jahr' },
    rows: [
      { titel: 'Die Werft', art: 'Serie', jahr: '2023' },
      { titel: 'Funkstille', art: 'Film', jahr: '2019' },
    ],
  });
  set('genre-familie', {
    name: 'Reihe Familie',
    fields: { titel: 'Titel' },
    rows: [{ titel: 'Kleine Riesen' }],
  });
  set('highlights', {
    name: 'Titelbild',
    fields: { titel: 'Titel', genre: 'Genre', dauer: 'Dauer', text: 'Kurzbeschreibung' },
    rows: [{ titel: 'Die Werft', genre: 'Krimi', dauer: '1 Staffel', text: 'Alt.' }],
  });
  set('neu-hinzugefuegt', {
    name: 'Neu hinzugefügt',
    fields: { titel: 'Titel', hinzugefuegt: 'Hinzugefügt' },
    rows: [
      { titel: 'Funkstille', hinzugefuegt: 'heute' },
      { titel: 'Kleine Riesen', hinzugefuegt: 'gestern' },
    ],
  });
  set('weiterschauen', {
    name: 'Weiterschauen',
    fields: { titel: 'Titel', folge: 'Folge', grund: 'Grund' },
    rows: [
      { titel: 'Die Werft', folge: 'S4 · F2 Ebbe', grund: 'Weil du Funkstille schaust' },
      { titel: 'Funkstille', folge: 'Film', grund: '' },
    ],
  });
  set('genres', { name: 'Genres', fields: { genre: 'Genre' }, rows: [{ genre: 'Krimi' }] });

  return { dir, folder };
};

const read = (folder, id) => JSON.parse(readFileSync(join(folder, 'data', `${id}.json`), 'utf8'));

test('the catalog gives each title its poster, backdrop and real title art, a mock logo counts as none', async () => {
  const titles = await catalogOf(catalog('catalog-read'));

  assert.equal(titles.length, TITLES.length);
  const werft = titles.find((title) => title.title === 'Akte Nord');
  assert.match(werft.images.poster, /akte-nord-k\.webp$/);
  assert.match(werft.images.backdrop, /akte-nord-b\.webp$/);
  assert.match(werft.images.logo, /akte-nord-l\.png$/);
  assert.equal(titles.find((title) => title.title === 'Ohne Logo').images.logo, null);
  await assert.rejects(catalogOf(join(root, 'nothing')), /kein tomflix-Katalog/);
});

test('every title set gets real catalog titles that fit it, one pick per title, with poster, cover and title art', async () => {
  const source = catalog('catalog-seed');
  const { dir, folder } = project('seed');

  const seeded = await seedImages({ project: dir, catalog: source });

  const krimi = read(folder, 'genre-krimi');
  assert.deepEqual(
    krimi.rows.map((row) => [row.titel, row.art]),
    [
      ['Akte Nord', 'Serie'],
      ['Hafenmord', 'Film'],
    ],
  );
  assert.deepEqual(krimi.images, ['poster', 'cover', 'titelart']);
  assert.deepEqual(krimi.rows[0], {
    titel: 'Akte Nord',
    art: 'Serie',
    jahr: '2020',
    poster: 'poster-akte-nord',
    cover: 'cover-akte-nord',
    titelart: 'titelart-akte-nord',
  });
  assert.equal(read(folder, 'genre-familie').rows[0].titel, 'Der Fuchs');
  const hero = read(folder, 'highlights').rows[0];
  assert.deepEqual(
    [hero.titel, hero.genre, hero.dauer, hero.text],
    ['Akte Nord', 'Krimi', '2 Staffeln', 'Akte Nord erzählt eine Geschichte.'],
  );
  assert.deepEqual(
    read(folder, 'neu-hinzugefuegt').rows.map((row) => [row.titel, row.hinzugefuegt]),
    [
      ['Der Fuchs', 'heute'],
      ['Hafenmord', 'gestern'],
    ],
  );
  const weiter = read(folder, 'weiterschauen').rows;
  assert.deepEqual(
    weiter.map((row) => [row.titel, row.folge, row.grund]),
    [
      ['Akte Nord', 'S2 · F2', 'Weil du Hafenmord schaust'],
      ['Hafenmord', 'Film', ''],
    ],
  );
  assert.equal(read(folder, 'genres').images, undefined);
  assert.equal(seeded.tomflix.length, 9);
  const record = JSON.parse(readFileSync(join(folder, 'assets', 'images.json'), 'utf8')).images;
  assert.deepEqual(record['cover-akte-nord'], { file: 'images/cover-akte-nord.webp' });
  assert.deepEqual(record['titelart-akte-nord'], { file: 'images/titelart-akte-nord.png' });
  assert.deepEqual(readFileSync(join(folder, 'assets', 'images', 'titelart-akte-nord.png')), PNG);
  assert.deepEqual((await startStateOf(folder)).errors, []);

  const before = statSync(join(folder, 'data', 'weiterschauen.json')).mtimeMs;
  const recordBefore = statSync(join(folder, 'assets', 'images.json')).mtimeMs;
  await seedImages({ project: dir, catalog: source });
  assert.equal(statSync(join(folder, 'data', 'weiterschauen.json')).mtimeMs, before);
  assert.equal(statSync(join(folder, 'assets', 'images.json')).mtimeMs, recordBefore);
});

test('a title without real title art gets an empty title-art field, never the mock logo', async () => {
  const source = catalog('catalog-mock');
  const { dir, folder } = project('mock');
  writeFileSync(
    join(folder, 'data', 'genre-familie.json'),
    json({ name: 'Reihe Familie', fields: { titel: 'Titel' }, rows: [{ titel: 'A' }, { titel: 'B' }] }),
  );

  await seedImages({ project: dir, catalog: source });

  const rows = read(folder, 'genre-familie').rows;
  const without = rows.find((row) => row.titel === 'Ohne Logo');
  assert.equal(without.titelart, '');
  assert.equal(without.poster, 'poster-ohne-logo');
  assert.ok(!existsSync(join(folder, 'assets', 'images', 'titelart-ohne-logo.png')));
});

test('seed-images refuses a project inside the SDK checkout, no catalog and a catalog file that is no picture', async () => {
  const checkout = fileURLToPath(new URL('../../..', import.meta.url));
  const source = catalog('catalog-bad');
  await assert.rejects(seedImages({ project: join(checkout, 'apps'), catalog: source }), /SDK-Checkout/);
  const { dir } = project('no-catalog');
  await assert.rejects(seedImages({ project: dir }), /--catalog/);
  writeFileSync(join(source, 'images', 'akte-nord-b.webp'), '<html>');
  await assert.rejects(seedImages({ project: dir, catalog: source }), /kein webp, png oder jpg/);
});
