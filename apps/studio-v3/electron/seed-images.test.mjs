import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startStateOf } from './product-state.mjs';
import { photoUrlOf, seedImages, slugOf } from './seed-images.mjs';

const root = mkdtempSync(join(tmpdir(), 'studio-v3-seed-images-'));
after(() => rmSync(root, { recursive: true, force: true }));

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

const project = (name) => {
  const dir = join(root, name);
  const folder = join(dir, '.ethlete', 'design', 'tomflix');
  mkdirSync(join(folder, 'data'), { recursive: true });
  writeFileSync(join(folder, 'product.json'), json({ name: 'Tomflix' }));
  writeFileSync(
    join(folder, 'data', 'highlights.json'),
    json({
      name: 'Titelbild',
      fields: { titel: 'Titel', jahr: 'Jahr' },
      rows: [{ titel: 'Nordlicht über Tromsø', jahr: '2024' }],
    }),
  );
  writeFileSync(
    join(folder, 'data', 'neu.json'),
    json({
      name: 'Neu',
      fields: { titel: 'Titel' },
      rows: [{ titel: 'Nordlicht über Tromsø' }, { titel: 'Der letzte Zug nach Görlitz' }],
    }),
  );
  writeFileSync(
    join(folder, 'data', 'genres.json'),
    json({ name: 'Genres', fields: { genre: 'Genre' }, rows: [{ genre: 'Krimi' }] }),
  );

  return { dir, folder };
};

const recordingFetch = () => {
  const urls = [];

  return { urls, fetchImage: async (url) => (urls.push(url), JPEG) };
};

test('a title gives a stable image slug and a seeded picsum address per aspect', () => {
  assert.equal(slugOf('Nordlicht über Tromsø'), 'nordlicht-ueber-tromso');
  assert.equal(slugOf('Der letzte Zug nach Görlitz'), 'der-letzte-zug-nach-goerlitz');
  assert.equal(photoUrlOf('poster-die-werft', 600, 900), 'https://picsum.photos/seed/poster-die-werft/600/900.jpg');
});

test('every title gets its poster and cover, the hero set a wide picture, each fetched once and recorded', async () => {
  const { dir, folder } = project('seed');
  const cache = join(root, 'cache-seed');
  const { urls, fetchImage } = recordingFetch();

  const seeded = await seedImages({ project: dir, cache, fetchImage });

  assert.deepEqual(seeded.tomflix.sort(), [
    'cover-der-letzte-zug-nach-goerlitz',
    'cover-nordlicht-ueber-tromso',
    'hero-nordlicht-ueber-tromso',
    'poster-der-letzte-zug-nach-goerlitz',
    'poster-nordlicht-ueber-tromso',
  ]);
  assert.equal(urls.length, 5);
  assert.ok(urls.includes('https://picsum.photos/seed/poster-nordlicht-ueber-tromso/600/900.jpg'));
  assert.ok(urls.includes('https://picsum.photos/seed/hero-nordlicht-ueber-tromso/2100/900.jpg'));
  const hero = JSON.parse(readFileSync(join(folder, 'data', 'highlights.json'), 'utf8'));
  assert.deepEqual(hero.images, ['poster', 'cover', 'hero']);
  assert.equal(hero.rows[0].poster, 'poster-nordlicht-ueber-tromso');
  const neu = JSON.parse(readFileSync(join(folder, 'data', 'neu.json'), 'utf8'));
  assert.deepEqual(neu.images, ['poster', 'cover']);
  assert.equal(JSON.parse(readFileSync(join(folder, 'data', 'genres.json'), 'utf8')).images, undefined);
  const record = JSON.parse(readFileSync(join(folder, 'assets', 'images.json'), 'utf8')).images;
  assert.deepEqual(record['cover-nordlicht-ueber-tromso'], { file: 'images/cover-nordlicht-ueber-tromso.jpg' });
  assert.deepEqual(readFileSync(join(folder, 'assets', 'images', 'poster-nordlicht-ueber-tromso.jpg')), JPEG);
  assert.deepEqual((await startStateOf(folder)).errors, []);

  const before = statSync(join(folder, 'data', 'neu.json')).mtimeMs;
  const again = recordingFetch();
  await seedImages({ project: dir, cache, fetchImage: again.fetchImage });
  assert.equal(again.urls.length, 0);
  assert.equal(statSync(join(folder, 'data', 'neu.json')).mtimeMs, before);

  const other = project('seed-cached');
  const cached = recordingFetch();
  await seedImages({ project: other.dir, cache, fetchImage: cached.fetchImage });
  assert.equal(cached.urls.length, 0);
});

test('a row keeps its own image id and an image the person swapped keeps its file', async () => {
  const { dir, folder } = project('keep');
  const path = join(folder, 'data', 'neu.json');
  const set = JSON.parse(readFileSync(path, 'utf8'));
  set.fields.poster = 'Plakat';
  set.images = ['poster'];
  set.rows[0].poster = 'plakat-nordlicht';
  writeFileSync(path, json(set));
  mkdirSync(join(folder, 'assets', 'images'), { recursive: true });
  writeFileSync(join(folder, 'assets', 'images', 'plakat-nordlicht.png'), 'own');
  writeFileSync(
    join(folder, 'assets', 'images.json'),
    json({ images: { 'plakat-nordlicht': { file: 'images/plakat-nordlicht.png' } } }),
  );

  await seedImages({ project: dir, cache: join(root, 'cache-keep'), fetchImage: recordingFetch().fetchImage });

  const stored = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(stored.fields.poster, 'Plakat');
  assert.equal(stored.rows[0].poster, 'plakat-nordlicht');
  const record = JSON.parse(readFileSync(join(folder, 'assets', 'images.json'), 'utf8')).images;
  assert.deepEqual(record['plakat-nordlicht'], { file: 'images/plakat-nordlicht.png' });
});

test('seed-images refuses a project inside the SDK checkout and a source that sends no jpg', async () => {
  const checkout = fileURLToPath(new URL('../../..', import.meta.url));
  await assert.rejects(seedImages({ project: join(checkout, 'apps'), fetchImage: async () => JPEG }), /SDK-Checkout/);
  const { dir } = project('not-jpeg');
  await assert.rejects(
    seedImages({ project: dir, cache: join(root, 'cache-bad'), fetchImage: async () => Buffer.from('<html>') }),
    /kein jpg/,
  );
});
