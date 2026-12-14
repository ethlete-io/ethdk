import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import type { IncomingMessage, ServerResponse } from 'node:http';
import sharp from 'sharp';
import { assetRequestOf, productAssetsHandler } from './product-assets-route.mts';
import { assetTargetOf, productAssetsOf, removeProductAssets, unusedFontFamiliesOf } from './product-assets.mts';

const withDesignRoot = (run: (designRoot: string) => void) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-assets-'));

  try {
    run(designRoot);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
};

const write = (file: string, content: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

test('lists every asset, sub folders included, with the parts and directions that use it', () =>
  withDesignRoot((designRoot) => {
    const shop = join(designRoot, 'shop');
    write(join(shop, 'assets', 'logo.webp'), 'webp');
    write(join(shop, 'assets', 'unused.png'), 'png');
    write(join(shop, 'assets', 'mark.svg'), '<svg/>');
    write(join(shop, 'assets', 'icons', 'et-check.svg'), '<svg/>');
    write(join(shop, 'assets', 'fonts', 'fraunces-600-italic.woff2'), 'font');
    write(join(shop, 'assets', 'notes.txt'), 'text');
    write(join(shop, 'merged.json'), JSON.stringify({ 'components/hero': {}, 'foundations/typography': {} }));
    write(
      join(shop, 'components', 'hero', 'direction.component.ts'),
      "import logo from '@assets/logo.webp';\nimport mark from '@assets/mark.svg?raw';",
    );
    write(
      join(shop, 'foundations', 'typography', 'direction.component.ts'),
      "const styles = `--et-font-family-heading: 'Fraunces', serif;`;",
    );
    write(join(shop, 'sketches', 'components-card', 'sketch.json'), JSON.stringify({ target: 'components/card' }));
    write(
      join(shop, 'sketches', 'components-card', 'b', 'direction.component.ts'),
      'import logo from "@assets/logo.webp";',
    );
    write(join(shop, 'sketches', 'components-card', 'a', 'direction.component.ts'), 'export {};');

    const assets = productAssetsOf(designRoot, 'shop');

    assert.deepEqual(
      assets.map(({ path, kind, users }) => ({ path, kind, users })),
      [
        { path: 'fonts/fraunces-600-italic.woff2', kind: 'font', users: ['foundations/typography'] },
        { path: 'icons/et-check.svg', kind: 'svg', users: ['foundations/icons'] },
        { path: 'logo.webp', kind: 'image', users: ['components/hero', 'Skizze components/card, Richtung b'] },
        { path: 'mark.svg', kind: 'svg', users: ['components/hero'] },
        { path: 'notes.txt', kind: 'other', users: [] },
        { path: 'unused.png', kind: 'image', users: [] },
      ],
    );
    assert.deepEqual(assets[0]?.font, { family: 'Fraunces', weight: 600, style: 'italic' });
    assert.equal(assets[2]?.size, 4);
    assert.match(assets[2]?.url ?? '', /^\/@fs\/.+\/shop\/assets\/logo\.webp\?v=\d+$/u);
  }));

test('names the font families no part or direction uses', () =>
  withDesignRoot((designRoot) => {
    const shop = join(designRoot, 'shop');
    write(join(shop, 'assets', 'fonts', 'fraunces-600-normal.woff2'), 'font');
    write(join(shop, 'assets', 'fonts', 'manrope-400-normal.woff2'), 'font');
    write(join(shop, 'assets', 'fonts', 'manrope-700-normal.woff2'), 'font');
    write(join(shop, 'assets', 'fonts', 'instrument-sans-400-normal.woff2'), 'font');
    write(join(shop, 'merged.json'), JSON.stringify({ 'foundations/typography': {} }));
    write(
      join(shop, 'foundations', 'typography', 'direction.component.ts'),
      "const styles = `--et-font-family-heading: 'Fraunces', serif;`;",
    );

    assert.deepEqual(unusedFontFamiliesOf(designRoot, 'shop'), ['Instrument Sans', 'Manrope']);
    assert.deepEqual(unusedFontFamiliesOf(designRoot, 'none'), []);
  }));

test('removes an unused image with its generated sizes and refuses a path outside assets', () =>
  withDesignRoot((designRoot) => {
    const assets = join(designRoot, 'shop', 'assets');
    write(join(assets, 'hero.png'), 'png');
    const hash = createHash('sha256').update('png').digest('hex');
    const sizes = [200, 400].map((width) => ({ file: `hero.png-${width}.webp`, width, height: width }));
    for (const { file } of sizes) write(join(assets, '.generated', file), 'webp');
    write(
      join(assets, '.generated', 'hero.png.json'),
      JSON.stringify({ source: 'hero.png', hash, dimensions: { width: 200, height: 200 }, widths: [200, 400], sizes }),
    );

    const result = removeProductAssets(designRoot, 'shop', ['hero.png', '../merged.json']);

    assert.deepEqual(result.removed, ['assets/hero.png']);
    assert.deepEqual(
      result.refused.map(({ path }) => path),
      ['../merged.json'],
    );
    assert.deepEqual(readdirSync(join(assets, '.generated')), []);
    assert.deepEqual(readdirSync(assets), ['.generated']);
  }));

const getAssets = (designRoot: string, product: string) => {
  let body = '';
  const res = { writeHead: () => res, end: (text: string) => (body = text) } as unknown as ServerResponse;

  productAssetsHandler(() => designRoot)(
    { method: 'GET', url: `/?product=${product}`, headers: {} } as IncomingMessage,
    res,
    () => undefined,
  );

  return JSON.parse(body) as {
    counter?: string;
    assets: { path: string; dimensions?: { width: number; height: number } | null }[];
    groups?: { name: string; derived: boolean; paths: string[] }[];
    samples?: {
      records: string | null;
      shapes: string[];
      consumers: { part: string; input: string }[];
      media: { path: string; kind: string; cases: string[]; url: string }[];
    }[];
  };
};

test('lists sample media under its records with the parts that take them, apart from the fixed assets', () =>
  withDesignRoot((designRoot) => {
    const tomflix = join(designRoot, 'tomflix');
    const samples = join(tomflix, 'sample-data');
    write(join(tomflix, 'assets', 'logo.svg'), '<svg/>');
    write(join(samples, 'shapes.ts'), 'export type Film = { title: string; poster: string };');
    write(join(samples, 'media', '1917-plakat.webp'), 'webp');
    write(join(samples, 'media', 'alien-plakat.webp'), 'webp');
    write(join(samples, 'media', 'loose.png'), 'png');
    write(
      join(samples, 'films.ts'),
      [
        "import type { Film } from './shapes';",
        "import poster1917 from './media/1917-plakat.webp';",
        "import alienPoster from './media/alien-plakat.webp?url';",
        "export default { '1917': { title: '1917', poster: poster1917 }, alien: { title: 'Alien', poster: alienPoster } } satisfies Record<string, Film>;",
      ].join('\n'),
    );
    write(
      join(samples, 'parts.json'),
      JSON.stringify({ 'components/film-card': { film: { shape: 'Film', records: 'films', cases: ['1917'] } } }),
    );

    const { assets, samples: groups } = getAssets(designRoot, 'tomflix');

    assert.deepEqual(
      assets.map(({ path }) => path),
      ['logo.svg'],
    );
    assert.deepEqual(
      groups?.map(({ records, shapes, consumers, media }) => ({
        records,
        shapes,
        consumers,
        media: media.map(({ path, kind, cases }) => ({ path, kind, cases })),
      })),
      [
        {
          records: 'films',
          shapes: ['Film'],
          consumers: [{ part: 'components/film-card', input: 'film' }],
          media: [
            { path: 'media/1917-plakat.webp', kind: 'image', cases: ['1917'] },
            { path: 'media/alien-plakat.webp', kind: 'image', cases: ['Alien'] },
          ],
        },
        {
          records: null,
          shapes: [],
          consumers: [],
          media: [{ path: 'media/loose.png', kind: 'image', cases: [] }],
        },
      ],
    );
    assert.match(groups?.[0]?.media[0]?.url ?? '', /^\/@fs\/.+\/sample-data\/media\/1917-plakat\.webp\?v=\d+$/u);
  }));

test('named and namespace media imports get their records like default imports', () =>
  withDesignRoot((designRoot) => {
    const samples = join(designRoot, 'tomflix', 'sample-data');
    for (const name of ['a', 'b', 'c']) write(join(samples, 'media', `${name}.webp`), 'webp');
    write(
      join(samples, 'films.ts'),
      [
        "import { default as poster } from './media/a.webp';",
        "import * as banner from './media/b.webp';",
        "import { url as cover, type Meta } from './media/c.webp';",
        'export default { one: { poster }, two: { banner }, three: { cover } };',
      ].join('\n'),
    );

    const { samples: groups } = getAssets(designRoot, 'tomflix');

    assert.deepEqual(
      groups?.[0]?.media.map(({ path, cases }) => ({ path, cases })),
      [
        { path: 'media/a.webp', cases: ['one'] },
        { path: 'media/b.webp', cases: ['two'] },
        { path: 'media/c.webp', cases: ['three'] },
      ],
    );
  }));

test('a case is labelled by its record title and falls back to the key', () =>
  withDesignRoot((designRoot) => {
    const samples = join(designRoot, 'tomflix', 'sample-data');
    for (const name of ['a', 'b']) write(join(samples, 'media', `${name}.webp`), 'webp');
    write(
      join(samples, 'films.ts'),
      [
        "import a from './media/a.webp';",
        "import b from './media/b.webp';",
        "export default { 'alien-das-unheimliche-wesen': { title: 'Alien – Das unheimliche Wesen', poster: a }, untitled: { poster: b } };",
      ].join('\n'),
    );

    const { samples: groups } = getAssets(designRoot, 'tomflix');

    assert.deepEqual(
      groups?.[0]?.media.map(({ path, cases }) => ({ path, cases })),
      [
        { path: 'media/a.webp', cases: ['Alien – Das unheimliche Wesen'] },
        { path: 'media/b.webp', cases: ['untitled'] },
      ],
    );
  }));

test('the counter reads fixed and sample files', () =>
  withDesignRoot((designRoot) => {
    const tomflix = join(designRoot, 'tomflix');
    write(join(tomflix, 'assets', 'logo.svg'), '<svg/>');
    write(join(tomflix, 'assets', 'mark.svg'), '<svg/>');
    write(join(tomflix, 'sample-data', 'media', 'a.webp'), 'webp');
    write(join(tomflix, 'sample-data', 'media', 'b.webp'), 'webp');
    write(join(tomflix, 'sample-data', 'media', 'c.webp'), 'webp');

    assert.equal(getAssets(designRoot, 'tomflix').counter, '2 fest · 3 Beispiel');
  }));

test('a product without an assets folder has no assets', () =>
  withDesignRoot((designRoot) => assert.deepEqual(productAssetsOf(designRoot, 'shop'), [])));

test('an upload path stays inside the assets folder', () => {
  const assetsDir = '/design/shop/assets';

  assert.equal(assetTargetOf(assetsDir, 'logo.webp'), '/design/shop/assets/logo.webp');
  assert.equal(
    assetTargetOf(assetsDir, 'fonts/inter-400-normal.woff2'),
    '/design/shop/assets/fonts/inter-400-normal.woff2',
  );
  for (const path of ['', '..', '../merged.json', 'fonts/../../x', '/etc/passwd', 'a//b', './a', 'a\\..\\b', 'a/'])
    assert.equal(assetTargetOf(assetsDir, path), null, path);
});

test('a request names a valid product and, for an upload, a valid path', () => {
  const designRootFor = () => '/design';

  assert.deepEqual(assetRequestOf('/?product=shop', designRootFor), {
    product: 'shop',
    designRoot: '/design',
    dir: '/design/shop/assets',
    target: null,
  });
  assert.equal(assetRequestOf('/?product=shop&path=a.png', designRootFor)?.target, '/design/shop/assets/a.png');
  assert.equal(assetRequestOf('/?product=..&path=a.png', designRootFor), null);
  assert.equal(assetRequestOf('/?product=shop&path=..%2Fmerged.json', designRootFor), null);
  assert.equal(assetRequestOf('/?product=shop&path=', designRootFor), null);
});

const webpOf = (width: number, height: number) => {
  const head = Buffer.alloc(30);
  head.write('RIFF', 0, 'latin1');
  head.write('WEBPVP8X', 8, 'latin1');
  head.writeUIntLE(width - 1, 24, 3);
  head.writeUIntLE(height - 1, 27, 3);

  return head;
};

test('the assets reply groups images that are sizes of one image by file name, with their pixel sizes', () =>
  withDesignRoot((designRoot) => {
    const assets = join(designRoot, 'tomflix', 'assets');
    const films = Array.from({ length: 26 }, (_, index) => `film-${String(index).padStart(2, '0')}-2021`);
    mkdirSync(assets, { recursive: true });
    for (const film of films) {
      writeFileSync(join(assets, `${film}-hintergrund.webp`), webpOf(1000, 563));
      writeFileSync(join(assets, `${film}-plakat.webp`), webpOf(400, 600));
      writeFileSync(join(assets, `${film}-plakat-klein.webp`), webpOf(200, 300));
    }
    write(join(assets, 'logo@2x.png'), 'png');
    write(join(assets, 'logo.png'), 'png');
    write(join(assets, 'solo-klein.png'), 'png');

    const { assets: listed, groups } = getAssets(designRoot, 'tomflix');
    const posters = groups?.filter(({ name }) => name.endsWith('-plakat')) ?? [];
    const backgrounds = groups?.filter(({ name }) => name.endsWith('-hintergrund')) ?? [];

    assert.equal(listed.length, 81);
    assert.equal(posters.length, 26);
    assert.ok(posters.every(({ derived, paths }) => derived && paths.length === 2));
    assert.deepEqual(posters[0], {
      name: 'film-00-2021-plakat',
      derived: true,
      paths: ['film-00-2021-plakat-klein.webp', 'film-00-2021-plakat.webp'],
    });
    assert.equal(backgrounds.length, 26);
    assert.ok(backgrounds.every(({ derived, paths }) => !derived && paths.length === 1));
    assert.deepEqual(
      groups
        ?.filter(({ name }) => name === 'logo' || name === 'solo-klein')
        .map(({ name, paths }) => ({ name, paths })),
      [
        { name: 'logo', paths: ['logo.png', 'logo@2x.png'] },
        { name: 'solo-klein', paths: ['solo-klein.png'] },
      ],
    );
    assert.deepEqual(listed.find(({ path }) => path === 'film-00-2021-plakat-klein.webp')?.dimensions, {
      width: 200,
      height: 300,
    });
  }));

const putAsset = (designRoot: string, query: string, bytes: Buffer) =>
  new Promise<{ status: number; body: Record<string, unknown> }>((done, fail) => {
    const request = Object.assign(Readable.from([bytes]), {
      method: 'PUT',
      url: `/?product=shop&${query}`,
      headers: { 'content-length': String(bytes.length) },
    }) as unknown as IncomingMessage;
    let status = 0;
    const res = {
      writeHead: (code: number) => ((status = code), res),
      end: (text: string) => done({ status, body: JSON.parse(text) as Record<string, unknown> }),
    } as unknown as ServerResponse;

    productAssetsHandler(() => designRoot)(request, res, fail);
  });

const posterOf = (width: number, height: number, background = '#3b82f6') =>
  sharp({ create: { width, height, channels: 3, background } })
    .png()
    .toBuffer();

const filesWithTimesIn = (dir: string): Record<string, number> =>
  Object.fromEntries(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const file = join(entry.parentPath, entry.name);

        return [relative(dir, file), statSync(file).mtimeMs];
      }),
  );

for (const folder of ['assets', 'sample-data'] as const)
  test(`a dropped image source in ${folder} is stored once with its generated sizes and a hash sidecar`, async () => {
    const designRoot = mkdtempSync(join(tmpdir(), 'product-assets-'));
    const query = `path=film-plakat.png${folder === 'sample-data' ? '&in=sample-data' : ''}`;
    const dir = join(designRoot, 'shop', folder);
    const generated = join(dir, '.generated');

    try {
      const source = await posterOf(1200, 1800);
      const first = await putAsset(designRoot, query, source);

      assert.equal(first.status, 200);
      assert.deepEqual(readFileSync(join(dir, 'film-plakat.png')), source);
      assert.deepEqual(readdirSync(generated).sort(), [
        'film-plakat.png-1200.webp',
        'film-plakat.png-200.webp',
        'film-plakat.png-400.webp',
        'film-plakat.png-800.webp',
        'film-plakat.png.json',
      ]);
      for (const [width, height] of [
        [200, 300],
        [400, 600],
        [800, 1200],
        [1200, 1800],
      ]) {
        const meta = await sharp(join(generated, `film-plakat.png-${width}.webp`)).metadata();
        assert.deepEqual([meta.format, meta.width, meta.height], ['webp', width, height]);
      }
      const sidecar = JSON.parse(readFileSync(join(generated, 'film-plakat.png.json'), 'utf8')) as Record<
        string,
        unknown
      >;
      assert.equal(sidecar['source'], 'film-plakat.png');
      assert.equal(sidecar['hash'], createHash('sha256').update(source).digest('hex'));
      assert.deepEqual(sidecar['dimensions'], { width: 1200, height: 1800 });
      assert.deepEqual(sidecar['widths'], [200, 400, 800, 1200, 1600]);
      assert.deepEqual(first.body['group'], {
        name: 'film-plakat',
        derived: false,
        paths: [
          'film-plakat.png',
          '.generated/film-plakat.png-200.webp',
          '.generated/film-plakat.png-400.webp',
          '.generated/film-plakat.png-800.webp',
          '.generated/film-plakat.png-1200.webp',
        ],
      });

      const listed =
        folder === 'assets'
          ? (first.body['assets'] as { path: string; sizes: { width: number }[] | null }[])
          : (first.body['samples'] as { media: { path: string; sizes: { width: number }[] | null }[] }[]).flatMap(
              ({ media }) => media,
            );
      assert.deepEqual(
        listed.map(({ path, sizes }) => [path, sizes?.map(({ width }) => width)]),
        [['film-plakat.png', [200, 400, 800]]],
      );

      const before = filesWithTimesIn(dir);
      await new Promise((wait) => setTimeout(wait, 20));
      const second = await putAsset(designRoot, query, source);
      assert.equal(second.status, 200);
      assert.deepEqual(filesWithTimesIn(dir), before);

      await putAsset(designRoot, query, await posterOf(300, 450, '#ef4444'));
      assert.deepEqual(readdirSync(generated).sort(), [
        'film-plakat.png-200.webp',
        'film-plakat.png-300.webp',
        'film-plakat.png.json',
      ]);
    } finally {
      rmSync(designRoot, { recursive: true, force: true });
    }
  });

test('an upload never writes into a generated folder nor sample-data records', () => {
  const designRootFor = () => '/design';

  assert.equal(assetRequestOf('/?product=shop&path=.generated%2Fa.webp', designRootFor), null);
  assert.equal(assetRequestOf('/?product=shop&path=films.ts&in=sample-data', designRootFor), null);
  assert.equal(assetRequestOf('/?product=shop&path=parts.json&in=sample-data', designRootFor), null);
  assert.equal(
    assetRequestOf('/?product=shop&path=a.png&in=sample-data', designRootFor)?.target,
    '/design/shop/sample-data/a.png',
  );
});

test('two sources with one stem keep both size sets, and a ?w= import counts as a user of its source', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-assets-'));
  const generated = join(designRoot, 'shop', 'assets', '.generated');

  try {
    write(
      join(designRoot, 'shop', 'sketches', 'pages-overview', 'a', 'art.ts'),
      "import poster from '@assets/a.png?w=200';\nexport default poster;\n",
    );
    await putAsset(designRoot, 'path=a.png', await posterOf(400, 600));
    const reply = await putAsset(
      designRoot,
      'path=a.jpg',
      await sharp({ create: { width: 300, height: 450, channels: 3, background: '#ef4444' } })
        .jpeg()
        .toBuffer(),
    );

    assert.deepEqual(readdirSync(generated).sort(), [
      'a.jpg-200.webp',
      'a.jpg-300.webp',
      'a.jpg.json',
      'a.png-200.webp',
      'a.png-400.webp',
      'a.png.json',
    ]);
    assert.deepEqual(
      (reply.body['assets'] as { path: string; sizes: { width: number }[] | null; users: string[] }[]).map(
        ({ path, sizes, users }) => [path, sizes?.map(({ width }) => width), users],
      ),
      [
        ['a.jpg', [200], []],
        ['a.png', [200], ['Skizze pages-overview, Richtung a']],
      ],
    );
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('a re-drop of a source removes the stem-named sizes and sidecar an earlier version left in .generated', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-assets-'));
  const generated = join(designRoot, 'shop', 'assets', '.generated');

  try {
    const source = await posterOf(400, 600);
    await putAsset(designRoot, 'path=a.png', source);
    for (const legacy of ['a-200.webp', 'a-400.webp', 'a.json']) write(join(generated, legacy), 'old');
    write(join(generated, 'b-200.webp'), 'other source');

    await putAsset(designRoot, 'path=a.png', source);

    assert.deepEqual(readdirSync(generated).sort(), ['a.png-200.webp', 'a.png-400.webp', 'a.png.json', 'b-200.webp']);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});
