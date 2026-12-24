import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import fsPromises from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { templateImportsOf } from './design-component.mjs';
import { writeSplitSections } from './fixtures/split-parts-page.mjs';
import { imageAssetsOf } from './images.mjs';
import { freePageTreeOf } from './page.mjs';
import { startStateOf } from './product-state.mjs';
import { splitFilesOf } from './split-page.mjs';

const root = mkdtempSync(join(tmpdir(), 'studio-v3-images-'));
after(() => rmSync(root, { recursive: true, force: true }));

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const poster = (asset, label) =>
  `<studio-media kind="image" asset="${asset}" purpose="Poster" aspect="2:3" label="${label}" class="poster"></studio-media>`;
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

const splitProductWithPosters = (name) => {
  const folder = join(root, name);
  writeSplitSections(folder, [
    {
      id: 'neu',
      name: 'Neu',
      html: `<section><ul><li>${poster('poster-nordlicht', 'Nordlicht')}</li><li>${poster('poster-hafen', 'Hafen')}</li></ul></section>`,
      css: '',
    },
    {
      id: 'tipp',
      name: 'Tipp',
      html: `<article>${poster('poster-nordlicht', 'Nordlicht')}<h2>Nordlicht</h2></article>`,
      css: '',
    },
  ]);

  return folder;
};

test('a placeholder image is parsed with its asset id, purpose and aspect', () => {
  assert.deepEqual(freePageTreeOf(poster('poster-nordlicht', 'Nordlicht')), [
    {
      kind: 'media',
      media: 'image',
      label: 'Nordlicht',
      className: 'poster',
      asset: 'poster-nordlicht',
      purpose: 'Poster',
      aspect: '2:3',
    },
  ]);
});

test('a picture without purpose and aspect is on the list with its real file, and the page is readable', async () => {
  const folder = join(root, 'lean');
  writeSplitSections(folder, [
    {
      id: 'team',
      name: 'Team',
      html: '<section><studio-media kind="image" asset="team"></studio-media></section>',
      css: '',
    },
  ]);
  mkdirSync(join(folder, 'assets/images'), { recursive: true });
  writeFileSync(join(folder, 'assets/images/team.png'), PNG);
  writeFileSync(join(folder, 'assets/images.json'), json({ images: { team: { file: 'images/team.png' } } }));
  const state = await startStateOf(folder);

  assert.deepEqual(state.errors, []);
  assert.deepEqual(
    state.images.map(({ id, purpose, aspect, file }) => [id, purpose, aspect, file]),
    [['team', undefined, undefined, 'images/team.png']],
  );
});

test('a placeholder image with an invented aspect or id is refused', () => {
  assert.deepEqual(
    freePageTreeOf('<studio-media kind="image" asset="poster-a" purpose="Poster" aspect="hoch"></studio-media>'),
    [],
  );
  assert.deepEqual(
    freePageTreeOf('<studio-media kind="image" asset="https://x.y/a.png" purpose="Poster" aspect="2:3">'),
    [],
  );
  assert.deepEqual(
    freePageTreeOf('<studio-media kind="video" asset="https://x.y/a.mp4" purpose="Clip" aspect="16:9">'),
    [],
  );
});

test('an image without an asset id is refused, a video needs none', () => {
  assert.deepEqual(
    freePageTreeOf('<studio-media kind="image" label="Flutlicht" class="cup-media"></studio-media>'),
    [],
  );
  assert.deepEqual(freePageTreeOf('<studio-media kind="video" label="Trailer"></studio-media>'), [
    { kind: 'media', media: 'video', label: 'Trailer', className: '' },
  ]);
});

test('Studio lists every image of the product once, as a placeholder with its uses per section', async () => {
  const state = await startStateOf(splitProductWithPosters('list'));

  assert.deepEqual(state.errors, []);
  assert.deepEqual(
    state.images.map((image) => [
      image.id,
      image.purpose,
      image.aspect,
      image.file,
      image.uses.map((use) => use.sectionId),
    ]),
    [
      ['poster-nordlicht', 'Poster', '2:3', null, ['neu', 'tipp']],
      ['poster-hafen', 'Poster', '2:3', null, ['neu']],
    ],
  );
  assert.deepEqual(state.imageUrls, {});
});

test('swapping a placeholder for a real file records it in assets and every use shows the real image', async () => {
  const { swapImage } = await import('./images.mjs');
  const folder = splitProductWithPosters('swap');
  const { pages } = await startStateOf(folder);

  await swapImage(folder, { id: 'poster-nordlicht', name: 'Nordlicht Plakat.PNG', bytes: PNG, pages });

  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'assets', 'images.json'), 'utf8')), {
    images: { 'poster-nordlicht': { file: 'images/poster-nordlicht.png' } },
  });
  assert.deepEqual(readFileSync(join(folder, 'assets', 'images', 'poster-nordlicht.png')), PNG);
  const state = await startStateOf(folder);
  const nordlicht = state.images.find((image) => image.id === 'poster-nordlicht');
  assert.equal(nordlicht.file, 'images/poster-nordlicht.png');
  assert.deepEqual(
    nordlicht.uses.map((use) => use.sectionId),
    ['neu', 'tipp'],
  );
  assert.equal(state.imageUrls['poster-nordlicht'], `data:image/png;base64,${PNG.toString('base64')}`);
  assert.equal(state.images.find((image) => image.id === 'poster-hafen').file, null);

  await swapImage(folder, { id: 'poster-nordlicht', name: 'neu.jpg', bytes: PNG, pages });
  assert.equal(existsSync(join(folder, 'assets', 'images', 'poster-nordlicht.png')), false);
  assert.equal((await startStateOf(folder)).images[0].file, 'images/poster-nordlicht.jpg');

  await assert.rejects(swapImage(folder, { id: 'poster-fremd', name: 'a.png', bytes: PNG, pages }), /Keine Seite/);
  await assert.rejects(swapImage(folder, { id: 'poster-hafen', name: 'a.svg', bytes: PNG, pages }), /kein Bild/);
});

test('a real image whose file is gone shows as a placeholder and names the missing file', async () => {
  const folder = splitProductWithPosters('gone');
  mkdirSync(join(folder, 'assets'), { recursive: true });
  writeFileSync(
    join(folder, 'assets', 'images.json'),
    json({ images: { 'poster-hafen': { file: 'images/poster-hafen.png' } } }),
  );

  const state = await startStateOf(folder);

  assert.deepEqual(state.errors, ['assets/images/poster-hafen.png fehlt']);
  assert.equal(state.images.find((image) => image.id === 'poster-hafen').file, null);
});

test('the agent prompt asks for placeholder images with purpose and aspect, never for invented URLs', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');

  assert.match(prompt, /<studio-media kind="image" asset="<id>" purpose="<Zweck>" aspect="<B:H>"/);
  assert.match(prompt, /never invent an image URL/i);
  assert.match(prompt, /same `asset` id/);
});

test('replacing a png with a jpeg keeps the png until the new record stands, and a failed record write keeps both', async () => {
  const { swapImage } = await import('./images.mjs');
  const { useTextWriter } = await import('./atomic-write.mjs');
  const { writeFile } = await import('node:fs/promises');
  const folder = splitProductWithPosters('replace-failing');
  const { pages } = await startStateOf(folder);
  await swapImage(folder, { id: 'poster-nordlicht', name: 'a.png', bytes: PNG, pages });
  const record = readFileSync(join(folder, 'assets', 'images.json'), 'utf8');

  const restore = useTextWriter(async (path, text) => {
    if (String(path).includes('images.json')) throw new Error('write refused');
    await writeFile(path, text);
  });
  await assert
    .rejects(swapImage(folder, { id: 'poster-nordlicht', name: 'b.jpg', bytes: PNG, pages }), /write refused/)
    .finally(restore);

  assert.equal(readFileSync(join(folder, 'assets', 'images.json'), 'utf8'), record);
  assert.deepEqual(readFileSync(join(folder, 'assets', 'images', 'poster-nordlicht.png')), PNG);
  assert.equal(existsSync(join(folder, 'assets', 'images', 'poster-nordlicht.jpg')), false);
});

test('layout rounds and section alternatives of rows bring their real images, an image a page already lists stays there', async () => {
  const { roundImagesOf } = await import('./images.mjs');
  const repeat = (media) =>
    `@for (one of neu(); track one.titel) {<studio-media kind="image" [asset]="one.poster" purpose="Poster" aspect="2:3" label="Poster" class="${media}"></studio-media><h3>{{ one.titel }}</h3>}`;
  const record = { 'poster-a': { file: 'images/poster-a.webp' }, 'poster-b': { file: 'images/poster-b.webp' } };
  const data = {
    neu: [
      { titel: 'A', poster: 'poster-a' },
      { titel: 'B', poster: 'poster-b' },
    ],
  };
  const variant = (id, html) => ({ id, name: id, page: { free: { html, css: '' } } });
  const found = roundImagesOf(
    {
      layoutRounds: [
        { number: 1, variants: [variant('kino', repeat('a'))] },
        { number: 'tipp:1', variants: [variant('a', poster('poster-c', 'C'))] },
      ],
    },
    record,
    data,
    [{ id: 'poster-b' }],
  );

  assert.deepEqual(
    found.map(({ id, file }) => [id, file]),
    [
      ['poster-a', 'images/poster-a.webp'],
      ['poster-c', null],
    ],
  );
});

test('a free start round of test-5 gets a data URL for each real asset it names, a missing one stays out', () => {
  const folder = join(mkdtempSync(join(tmpdir(), 'studio-v3-free-assets-')), 'tomflix');
  cpSync(new URL('./fixtures/b1955-test-5/.ethlete/design/tomflix/', import.meta.url), folder, { recursive: true });
  cpSync(
    new URL('./fixtures/b1955-test-5/.ethlete/design/config.json', import.meta.url),
    join(folder, '../config.json'),
  );
  after(() => rmSync(dirname(folder), { recursive: true, force: true }));
  const round = join(folder, 'pages', 'start', 'layouts-round-1');
  rmSync(round, { recursive: true });
  mkdirSync(round);
  for (const id of ['eins', 'zwei']) {
    writeFileSync(join(round, `${id}.json`), JSON.stringify({ name: id, why: 'w', recommended: id === 'eins' }));
    writeFileSync(
      join(round, `${id}.html`),
      `<header data-section="kopf"><img src="assets/logo.svg" alt=""></header><main data-section="reihe"><img src="./assets/images/cover-arcane.webp" alt=""><img src="assets/images/fehlt.webp" alt=""></main>`,
    );
    writeFileSync(join(round, `${id}.css`), `main { background: url('/assets/images/cover-arcane.webp'); }`);
  }

  return startStateOf(folder).then((state) => {
    assert.deepEqual(state.errors, []);
    assert.equal(state.layoutRounds[0].variants.length, 2);
    assert.match(readFileSync(join(round, 'eins.html'), 'utf8'), /src="\.\/assets\/images\/cover-arcane\.webp"/u);
  });
});

test('the placeholder is no unknown element of the template', () => {
  const read = templateImportsOf('<studio-media kind="video" label="Probe"></studio-media>', 'page.html');

  assert.deepEqual(read.unknownElements, []);
  assert.deepEqual(read.studioImports, ['StudioMediaComponent']);
});

test('the split css keeps a rule on the video tag beside the video', () => {
  const { files } = splitFilesOf({
    html: '<section data-section="buehne"><div class="grid"><studio-media kind="video" label="Probe"></studio-media></div></section>',
    css: '.grid studio-media{border-radius:2rem}',
  });

  assert.match(files['elements/buehne/buehne.css'], /studio-media/u);
});

const withReadsEndingIn = async (names, read) => {
  const real = { stat: fsPromises.stat, readFile: fsPromises.readFile };
  for (const [method, original] of Object.entries(real)) {
    const held = new Map();
    fsPromises[method] = async (path, ...rest) => {
      const result = await original(path, ...rest);
      await new Promise((release) => {
        held.set(basename(path), release);
        if (held.size === names.length) for (const name of names) held.get(name)();
      });

      return result;
    };
  }
  syncBuiltinESMExports();
  try {
    return await read();
  } finally {
    Object.assign(fsPromises, real);
    syncBuiltinESMExports();
  }
};

test('equal files give the same JSON in whatever order their reads end', async () => {
  const folder = join(root, 'read-order');
  mkdirSync(join(folder, 'assets', 'images'), { recursive: true });
  const names = ['eins.png', 'zwei.png', 'drei.png'];
  for (const name of names) writeFileSync(join(folder, 'assets', 'images', name), PNG);
  const images = names.map((name) => ({ id: name.slice(0, -4), file: `images/${name}` }));
  const record = Object.fromEntries(images.map(({ id, file }) => [id, { file }]));
  const read = () => imageAssetsOf(folder, record, images);

  const first = await withReadsEndingIn(names, read);
  const second = await withReadsEndingIn(names.toReversed(), read);

  assert.equal(Object.keys(first.sources).length, 6);
  assert.equal(JSON.stringify(second.sources), JSON.stringify(first.sources));
  assert.equal(JSON.stringify(second.previews), JSON.stringify(first.previews));
});
