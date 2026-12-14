import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { partSamplesOf } from '../../server/product-samples.mts';
import { partsWithInput, recordsCodeOf, SAMPLE_FIELD_RULE, shapesCodeOf } from './sample.mjs';

const script = fileURLToPath(new URL('../sketch-agent.mjs', import.meta.url));

/** @param {string[]} args @param {string} project */
const agent = (project, args) =>
  spawnSync(process.execPath, [script, 'sample', '--project', project, '--product', 'shop', ...args], {
    encoding: 'utf8',
  });

/** @param {import('node:child_process').SpawnSyncReturns<string>} result */
const hinted = (result) => result.status === 0 && /stand under that key in no data file/u.test(result.stdout);

const projectWithPoster = async () => {
  const project = mkdtempSync(join(tmpdir(), 'sample-agent-'));
  const assets = join(project, '.ethlete/design/shop/assets');
  mkdirSync(assets, { recursive: true });
  writeFileSync(join(project, '.ethlete/design/config.json'), '{}\n');
  const png = await sharp({ create: { width: 500, height: 750, channels: 3, background: '#336699' } })
    .png()
    .toBuffer();
  writeFileSync(join(assets, 'poster-a.png'), png);
  writeFileSync(join(assets, 'poster-b.png'), png);
  mkdirSync(join(project, 'data'), { recursive: true });
  writeFileSync(join(project, 'data/items.json'), '[{"title":"A"},{"title":"B"},{"title":"C"}]\n');

  return project;
};

test('sample moves the poster into sample-data and wires the records to the part input', async () => {
  const project = await projectWithPoster();
  const product = join(project, '.ethlete/design/shop');
  try {
    const first = agent(project, [
      ...['--records', 'items', '--shape', 'Item', '--name', "it's-a"],
      ...['--field', 'title=A', '--media', 'image=poster-a.png', '--part', 'components/card', '--input', 'item'],
    ]);
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /Moved assets\/poster-a\.png to sample-data\/media\/poster-a\.png/u);
    assert.match(first.stdout, /declare item = input\.required<Item>\(\)/u);
    assert.equal(existsSync(join(product, 'assets/poster-a.png')), false);
    assert.equal(existsSync(join(product, 'sample-data/media/.generated/poster-a.png-400.webp')), true);

    const second = agent(project, [
      ...['--records', 'items', '--shape', 'Item', '--name', 'b', '--field', 'title=B'],
      ...['--media', 'image=@assets/poster-b.png?w=400'],
    ]);
    assert.equal(second.status, 0, second.stderr);

    const again = agent(project, [
      ...['--records', 'items', '--shape', 'Item', '--name', 'c', '--field', 'title=C'],
      ...['--media', 'image=media/poster-a.png?w=200'],
    ]);
    assert.equal(again.status, 0, again.stderr);

    const records = readFileSync(join(product, 'sample-data/items.ts'), 'utf8');
    assert.match(records, /import imageItSA from '\.\/media\/poster-a\.png';/u);
    assert.match(records, /import imageB from '\.\/media\/poster-b\.png\?w=400';/u);
    assert.match(records, /import imageC from '\.\/media\/poster-a\.png\?w=200';/u);
    assert.match(
      records,
      /'it\\'s-a': \{ title: 'A', image: imageItSA \},\n {2}b: \{ title: 'B', image: imageB \},\n {2}c: \{ title: 'C', image: imageC \},/u,
    );
    assert.equal(
      readFileSync(join(product, 'sample-data/shapes.ts'), 'utf8'),
      'export type Item = { title: string; image: string };\n',
    );

    const samples = partSamplesOf(join(project, '.ethlete/design'), 'shop', 'components/card');
    assert.deepEqual(samples.problems, []);
    assert.deepEqual(
      samples.inputs.map(({ input, shape, records: name }) => ({ input, shape, records: name })),
      [{ input: 'item', shape: 'Item', records: 'items' }],
    );
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('sample refuses an asset a merged part imports and writes nothing', async () => {
  const project = await projectWithPoster();
  const product = join(project, '.ethlete/design/shop');
  mkdirSync(join(product, 'components/hero'), { recursive: true });
  writeFileSync(
    join(product, 'components/hero/direction.component.ts'),
    "import url from '@assets/poster-a.png';\nexport default class {}\n",
  );
  writeFileSync(join(product, 'merged.json'), '{ "components/hero": {} }\n');
  try {
    const run = agent(project, [
      '--records',
      'items',
      '--shape',
      'Item',
      '--name',
      'a',
      '--media',
      'image=poster-a.png',
    ]);
    assert.equal(run.status, 1);
    assert.match(run.stderr, /assets\/poster-a\.png is used by/u);
    assert.equal(existsSync(join(product, 'sample-data')), false);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('sample --list names the images a part does not import', async () => {
  const project = await projectWithPoster();
  const product = join(project, '.ethlete/design/shop');
  mkdirSync(join(product, 'components/hero'), { recursive: true });
  writeFileSync(join(product, 'components/hero/direction.component.ts'), "import url from '@assets/poster-a.png';\n");
  writeFileSync(join(product, 'merged.json'), '{ "components/hero": {} }\n');
  try {
    const run = agent(project, ['--list']);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /no part or sketch imports \(1\)[^\n]*\n {2}poster-b\.png\n1 more image/u);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('recordsCodeOf sets given keys of a record and keeps the rest', () => {
  const code = [
    "import type { Film } from './shapes';",
    '',
    'export default {',
    "  a: { title: 'A', year: 1999 },",
    '} satisfies Record<string, Film>;',
    '',
  ].join('\n');

  assert.equal(
    recordsCodeOf(
      code,
      'Film',
      'a',
      [
        { key: 'title', value: "'B'" },
        { key: 'poster', value: 'posterA' },
      ],
      ["import posterA from './media/a.png';"],
    ),
    [
      "import type { Film } from './shapes';",
      "import posterA from './media/a.png';",
      '',
      'export default {',
      "  a: { title: 'B', year: 1999, poster: posterA },",
      '} satisfies Record<string, Film>;',
      '',
    ].join('\n'),
  );
});

test('shapesCodeOf leaves a declared shape alone', () => {
  assert.equal(shapesCodeOf('export interface Film { title: string }\n', 'Film', ['title']), null);
  assert.equal(shapesCodeOf('', 'Film', ['title']), 'export type Film = { title: string };\n');
});

test('partsWithInput adds the record to explicit cases of the same records only', () => {
  const parts = { 'components/card': { item: { shape: 'Item', records: 'items', cases: ['a'] } } };

  assert.deepEqual(partsWithInput(parts, 'components/card', 'item', 'Item', 'items', 'b')['components/card'], {
    item: { shape: 'Item', records: 'items', cases: ['a', 'b'] },
  });
  assert.deepEqual(partsWithInput(parts, 'components/card', 'item', 'Item', 'other', 'b')['components/card'], {
    item: { shape: 'Item', records: 'other' },
  });
});

test('shapesCodeOf adds the fields a declared shape lacks', () => {
  assert.equal(
    shapesCodeOf('export type Film = { title: string; year: string };\n', 'Film', ['title', 'genre', 'format']),
    'export type Film = { title: string; year: string; genre: string; format: string };\n',
  );
  assert.equal(
    shapesCodeOf('export type Film = {\n  title: string;\n};\n', 'Film', ['title', 'genre']),
    'export type Film = {\n  title: string;\n  genre: string;\n};\n',
  );
  assert.equal(shapesCodeOf('export type Film = { title: string };\n', 'Film', ['title']), null);
});

test('partsWithInput marks an input as one list and keeps it for the next record', () => {
  const listed = partsWithInput({}, 'pages/start', 'films', 'Film', 'films', 'a', true);

  assert.deepEqual(listed['pages/start'], { films: { shape: 'Film', records: 'films', list: true } });
  assert.deepEqual(partsWithInput(listed, 'pages/start', 'films', 'Film', 'films', 'b')['pages/start'], {
    films: { shape: 'Film', records: 'films', list: true },
  });
});

test('sample --as-list wires every record as one list and the shape holds every field', () => {
  const project = mkdtempSync(join(tmpdir(), 'sample-agent-list-'));
  const samples = join(project, '.ethlete/design/shop/sample-data');
  mkdirSync(samples, { recursive: true });
  writeFileSync(join(project, '.ethlete/design/config.json'), '{}\n');
  writeFileSync(join(samples, 'shapes.ts'), 'export type Film = { title: string; year: string };\n');
  mkdirSync(join(project, 'data'), { recursive: true });
  writeFileSync(join(project, 'data/films.json'), '[{"title":"B","genre":"Drama","status":"seen"}]\n');
  writeFileSync(
    join(samples, 'films.ts'),
    "import type { Film } from './shapes';\n\nexport default {\n  a: { title: 'A', year: '2019' },\n} satisfies Record<string, Film>;\n",
  );
  try {
    const run = agent(project, [
      ...['--records', 'films', '--shape', 'Film', '--name', 'b', '--field', 'title=B', '--field', 'genre=Drama'],
      ...['--field', 'status=seen', '--part', 'pages/start', '--input', 'films', '--as-list'],
    ]);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /input\.required<Film\[\]>\(\)/u);
    assert.equal(
      readFileSync(join(samples, 'shapes.ts'), 'utf8'),
      'export type Film = { title: string; year: string; genre: string; status: string };\n',
    );

    const { inputs } = partSamplesOf(join(project, '.ethlete/design'), 'shop', 'pages/start');
    assert.equal(inputs[0]?.list, true);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

const hoerbarSeriesTile = () => {
  const project = mkdtempSync(join(tmpdir(), 'sample-agent-unwire-'));
  const samples = join(project, '.ethlete/design/hoerbar/sample-data');
  mkdirSync(samples, { recursive: true });
  writeFileSync(join(project, '.ethlete/design/config.json'), '{}\n');
  writeFileSync(join(samples, 'shapes.ts'), 'export type Series = { title: string; host: string };\n');
  writeFileSync(
    join(samples, 'series.ts'),
    "import type { Series } from './shapes';\n\nexport default {\n  nachtschicht: { title: 'Nachtschicht', host: 'A' },\n} satisfies Record<string, Series>;\n",
  );
  const wired = { shape: 'Series', records: 'series' };
  writeFileSync(
    join(samples, 'parts.json'),
    `${JSON.stringify({ 'pages/home': { series: { ...wired, list: true } }, 'components/series-tile': { series: wired, seriesItem: wired } }, null, 2)}\n`,
  );

  return project;
};

/** @param {string[]} args @param {string} project */
const hoerbarAgent = (project, args) =>
  spawnSync(process.execPath, [script, 'sample', '--project', project, '--product', 'hoerbar', ...args], {
    encoding: 'utf8',
  });

/** @param {string} project @param {string} part */
const wiredInputsOf = (project, part) =>
  partSamplesOf(join(project, '.ethlete/design'), 'hoerbar', part).inputs.map(({ input }) => input);

test('sample --remove drops the old series wiring of hoerbar-5 series-tile and keeps seriesItem and the page', () => {
  const project = hoerbarSeriesTile();
  try {
    const run = hoerbarAgent(project, ['--part', 'components/series-tile', '--input', 'series', '--remove']);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /Removed the sample wiring of components\/series-tile input series/u);
    assert.deepEqual(wiredInputsOf(project, 'components/series-tile'), ['seriesItem']);
    assert.deepEqual(wiredInputsOf(project, 'pages/home'), ['series']);

    const again = hoerbarAgent(project, ['--part', 'components/series-tile', '--input', 'series', '--remove']);
    assert.notEqual(again.status, 0);
    assert.match(again.stderr, /components\/series-tile has no sample wiring on input series; wired: seriesItem/u);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('sample --rename moves a wiring to the new input name and refuses a name that is wired already', () => {
  const project = hoerbarSeriesTile();
  try {
    const taken = hoerbarAgent(project, [
      '--part',
      'components/series-tile',
      '--input',
      'series',
      '--rename',
      'seriesItem',
    ]);
    assert.notEqual(taken.status, 0);
    assert.match(taken.stderr, /input seriesItem is wired already/u);

    assert.equal(
      hoerbarAgent(project, ['--part', 'components/series-tile', '--input', 'seriesItem', '--remove']).status,
      0,
    );
    const run = hoerbarAgent(project, ['--part', 'components/series-tile', '--input', 'series', '--rename', 'item']);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /Renamed the sample wiring of components\/series-tile input series to item/u);
    assert.deepEqual(wiredInputsOf(project, 'components/series-tile'), ['item']);

    const parts = JSON.parse(readFileSync(join(project, '.ethlete/design/hoerbar/sample-data/parts.json'), 'utf8'));
    assert.deepEqual(parts['components/series-tile'], { item: { shape: 'Series', records: 'series' } });

    assert.equal(hoerbarAgent(project, ['--part', 'components/series-tile', '--input', 'item', '--remove']).status, 0);
    assert.equal(
      'components/series-tile' in
        JSON.parse(readFileSync(join(project, '.ethlete/design/hoerbar/sample-data/parts.json'), 'utf8')),
      false,
    );
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

const item = (key, n) =>
  `  ${key}: { title: '${key}', cover: cover${n}, coverSmall: small${n}, banner: banner${n} },\n`;

test('create and wait name the sample records with their own image fields and how to use them', () => {
  const project = mkdtempSync(join(tmpdir(), 'sample-work-'));
  const design = join(project, '.ethlete/design');
  const sampleDir = join(design, 'shop/sample-data');
  try {
    mkdirSync(sampleDir, { recursive: true });
    writeFileSync(join(design, 'config.json'), '{}\n');
    writeFileSync(join(sampleDir, 'shapes.ts'), 'export type Item = { title: string; cover: string };\n');
    const imports = [1, 2]
      .flatMap((n) => [`cover${n}`, `small${n}`, `banner${n}`].map((b) => `import ${b} from './media/${b}.webp';`))
      .join('\n');
    writeFileSync(
      join(sampleDir, 'items.ts'),
      `import type { Item } from './shapes';\n${imports}\n\nexport default {\n${item('first', 1)}${item('second', 2)}} satisfies Record<string, Item>;\n`,
    );

    const typography = spawnSync(
      process.execPath,
      [script, 'create', '--project', project, '--product', 'shop', '--layer', 'foundations', '--name', 'typography'],
      { encoding: 'utf8' },
    );
    assert.equal(typography.status, 0, typography.stderr);

    const created = spawnSync(
      process.execPath,
      [script, 'create', '--project', project, '--product', 'shop', '--layer', 'pages', '--name', 'start'],
      { encoding: 'utf8' },
    );
    assert.equal(created.status, 0, created.stderr);
    assert.match(
      created.stdout,
      /sample-data\/items\.ts holds 2 Item records with 6 images \(cover, coverSmall, banner\)/u,
    );
    assert.match(created.stdout, /never by importing the file/u);
    assert.match(created.stdout, /render its cover, coverSmall, banner fields as the image src/u);
    assert.doesNotMatch(created.stdout, /poster|backdrop|title ?art/iu);
    assert.doesNotMatch(created.stdout, /comes from the project's own data under the same key/u);
    assert.match(created.stdout, /sample --product shop --records items --shape Item --name first --part/u);

    const waited = spawnSync(
      process.execPath,
      [script, 'wait', '--project', project, '--product', 'shop', '--timeout', '1', '--verbose'],
      { encoding: 'utf8' },
    );
    assert.match(
      waited.stdout,
      /sample-data\/items\.ts holds 2 Item records with 6 images \(cover, coverSmall, banner\)/u,
    );
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('create and wait tell the agent to build sample data with images first, from a local source when one exists', () => {
  const project = mkdtempSync(join(tmpdir(), 'sample-build-'));
  const design = join(project, '.ethlete/design');
  try {
    mkdirSync(join(design, 'shop'), { recursive: true });
    writeFileSync(join(design, 'config.json'), '{}\n');
    mkdirSync(join(project, 'app-a/data/images'), { recursive: true });
    writeFileSync(join(project, 'app-a/data/catalog.json'), '{"entries":[]}\n');
    for (let n = 0; n < 25; n++) writeFileSync(join(project, `app-a/data/images/art-${n}.webp`), 'x');
    mkdirSync(join(project, 'app-b/assets'), { recursive: true });
    for (let n = 0; n < 3; n++) writeFileSync(join(project, `app-b/assets/icon-${n}.png`), 'x');

    const typography = spawnSync(
      process.execPath,
      [script, 'create', '--project', project, '--product', 'shop', '--layer', 'foundations', '--name', 'typography'],
      { encoding: 'utf8' },
    );
    assert.equal(typography.status, 0, typography.stderr);

    const created = spawnSync(
      process.execPath,
      [script, 'create', '--project', project, '--product', 'shop', '--layer', 'pages', '--name', 'start'],
      { encoding: 'utf8' },
    );
    assert.equal(created.status, 0, created.stderr);
    assert.match(created.stdout, /No sample data with images in shop/u);
    assert.match(created.stdout, /--media <image field>=<file>, one --media per image field of the record/u);
    assert.doesNotMatch(created.stdout, /poster|backdrop|title ?art/iu);
    assert.match(
      created.stdout,
      /project's own files first: app-a\/data\/images\/ \(25 images, data in app-a\/data\/catalog\.json\)/u,
    );
    assert.doesNotMatch(created.stdout, /app-b/u);
    assert.match(created.stdout, /go to the network only for what the local files lack/u);

    rmSync(join(project, 'app-a'), { recursive: true });
    const noLocal = spawnSync(
      process.execPath,
      [script, 'wait', '--project', project, '--product', 'shop', '--timeout', '1', '--verbose'],
      { encoding: 'utf8' },
    );
    assert.match(noLocal.stdout, /No sample data with images in shop/u);
    assert.match(noLocal.stdout, /no local image folder: take the image URLs from the product's source/u);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('the help names the sample field rule once', () => {
  const help = spawnSync(process.execPath, [script, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.equal(help.stdout.split(SAMPLE_FIELD_RULE).length, 2);
});

test('sample takes field values from the project data and writes one that no data holds with a hint', () => {
  const project = mkdtempSync(join(tmpdir(), 'sample-field-'));
  const samples = join(project, '.ethlete/design/shop/sample-data');
  mkdirSync(samples, { recursive: true });
  mkdirSync(join(project, 'app-a/fixtures'), { recursive: true });
  writeFileSync(join(project, '.ethlete/design/config.json'), '{}\n');
  writeFileSync(
    join(project, 'app-a/fixtures/shows.json'),
    '{"shows":[{"name":"Alpha Show","seasons":7,"episodes":131}]}\n',
  );
  writeFileSync(join(samples, 'shapes.ts'), 'export type Show = { title: string; seasons: string };\n');
  writeFileSync(
    join(samples, 'shows.ts'),
    "import type { Show } from './shapes';\n\nexport default {\n  old: { title: 'Old', seasons: '99' },\n} satisfies Record<string, Show>;\n",
  );
  const sample = (/** @type {string[]} */ args) =>
    agent(project, ['--records', 'shows', '--shape', 'Show', '--name', 'alpha', ...args]);
  try {
    const invented = sample(['--field', 'title=Alpha Show', '--field', 'seasons=3', '--field', 'episodes=29']);
    assert.equal(invented.status, 0, invented.stderr);
    assert.match(invented.stdout, /Hint: seasons=3, episodes=29 stand under that key in no data file/u);
    assert.match(invented.stdout, /ask the designer which value to use/u);
    assert.match(readFileSync(join(samples, 'shows.ts'), 'utf8'), /alpha: \{ title: 'Alpha Show', seasons: '3'/u);

    const fromData = sample(['--field', 'title=Alpha Show', '--field', 'seasons=7', '--field', 'episodes=131']);
    assert.equal(fromData.status, 0, fromData.stderr);
    assert.ok(!hinted(fromData), fromData.stdout);
    assert.match(
      readFileSync(join(samples, 'shows.ts'), 'utf8'),
      /alpha: \{ title: 'Alpha Show', seasons: '7', episodes: '131' \}/u,
    );

    const ownValue = agent(project, [
      '--records',
      'shows',
      '--shape',
      'Show',
      '--name',
      'beta',
      '--field',
      'seasons=99',
    ]);
    assert.equal(ownValue.status, 0, ownValue.stderr);
    assert.ok(!hinted(ownValue), ownValue.stdout);
    const otherKey = agent(project, ['--records', 'shows', '--shape', 'Show', '--name', 'beta', '--field', 'title=99']);
    assert.ok(hinted(otherKey), otherKey.stdout);

    mkdirSync(join(project, '.ethlete/design/shop/comments'), { recursive: true });
    writeFileSync(join(project, '.ethlete/design/shop/comments/c1.json'), '{"text":"gamma has 4 seasons, use that"}\n');
    const given = agent(project, ['--records', 'shows', '--shape', 'Show', '--name', 'gamma', '--field', 'seasons=4']);
    assert.ok(!hinted(given) && given.status === 0, given.stdout + given.stderr);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('a value found only as an unrelated number or only in a sample-written record gets a hint', () => {
  const project = mkdtempSync(join(tmpdir(), 'sample-field-key-'));
  const samples = join(project, '.ethlete/design/shop/sample-data');
  mkdirSync(samples, { recursive: true });
  mkdirSync(join(project, 'app-a'), { recursive: true });
  writeFileSync(join(project, '.ethlete/design/config.json'), '{}\n');
  writeFileSync(
    join(project, 'app-a/titles.ts'),
    "export const titles = [{ name: 'Dark', numberOfSeasons: 3, runtime: 60 }, { name: 'Lost', seasons: 6 }];\n",
  );
  writeFileSync(join(project, 'app-a/rows.csv'), 'Title,Release Year\nHeat,1995\n');
  const sample = (/** @type {string} */ name, /** @type {string[]} */ args) =>
    agent(project, ['--records', 'shows', '--shape', 'Show', '--name', name, ...args]);
  try {
    const unrelated = sample('x', ['--field', 'seasons=60']);
    assert.ok(hinted(unrelated), unrelated.stdout + unrelated.stderr);
    assert.match(unrelated.stdout, /Hint: seasons=60 stand under that key/u);

    assert.ok(hinted(sample('x', ['--field', 'title=60'])));

    const right = sample('dark', ['--field', 'title=Dark', '--field', 'seasons=3', '--field', 'year=1995']);
    assert.ok(hinted(right), 'year 1995 belongs to Release Year, not to year');
    assert.match(right.stdout, /Hint: year=1995 stand/u);
    const rightKey = sample('dark', ['--field', 'title=Dark', '--field', 'seasons=3', '--field', 'releaseYear=1995']);
    assert.ok(!hinted(rightKey) && rightKey.status === 0, rightKey.stdout + rightKey.stderr);

    const accepted = sample('dark', ['--field', 'title=Dark', '--field', 'seasons=3', '--field', 'runtime=60']);
    assert.ok(!hinted(accepted) && accepted.status === 0, accepted.stdout + accepted.stderr);

    const echo = sample('dark2', ['--field', 'seasons=6', '--field', 'title=Dark']);
    assert.ok(!hinted(echo) && echo.status === 0, echo.stdout + echo.stderr);
    rmSync(join(project, 'app-a/titles.ts'));
    const fromOwnRecord = sample('dark3', ['--field', 'title=Dark']);
    assert.ok(hinted(fromOwnRecord), fromOwnRecord.stdout);
    assert.match(fromOwnRecord.stdout, /values an earlier sample call wrote do not count/u);

    const csv = sample('heat', ['--field', 'title=Heat']);
    assert.ok(!hinted(csv) && csv.status === 0, csv.stdout + csv.stderr);
    assert.ok(hinted(sample('heat', ['--field', 'title=1995'])));
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('a designer comment counts when it names the field and the value together', () => {
  const project = mkdtempSync(join(tmpdir(), 'sample-field-text-'));
  mkdirSync(join(project, '.ethlete/design/shop/comments'), { recursive: true });
  writeFileSync(join(project, '.ethlete/design/config.json'), '{}\n');
  writeFileSync(
    join(project, '.ethlete/design/shop/comments/c.json'),
    '{"text":"Make the cards 8 wide. Dark has 3 seasons."}\n',
  );
  try {
    const run = (/** @type {string} */ field) =>
      agent(project, ['--records', 'shows', '--shape', 'Show', '--name', 'd', '--field', field]);
    const named = run('seasons=3');
    assert.equal(named.status, 0, named.stderr);
    assert.ok(!hinted(named), named.stdout);
    assert.ok(hinted(run('episodes=3')));
    assert.ok(hinted(run('seasons=8')));
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('a record being rewritten does not count as the data for its own values', () => {
  const project = mkdtempSync(join(tmpdir(), 'sample-field-self-'));
  const samples = join(project, '.ethlete/design/shop/sample-data');
  mkdirSync(samples, { recursive: true });
  writeFileSync(join(project, '.ethlete/design/config.json'), '{}\n');
  writeFileSync(
    join(samples, 'shows.ts'),
    "import type { Show } from './shapes';\n\nexport default {\n  alpha: { title: 'Alpha', seasons: '9' },\n} satisfies Record<string, Show>;\n",
  );
  try {
    const run = agent(project, ['--records', 'shows', '--shape', 'Show', '--name', 'alpha', '--field', 'seasons=9']);
    assert.ok(hinted(run), run.stdout + run.stderr);
    assert.match(run.stdout, /Hint: seasons=9 stand under that key in no data file/u);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('create, edit and wait name sample records without images, their fields and how to wire them', () => {
  const project = mkdtempSync(join(tmpdir(), 'sample-records-'));
  const design = join(project, '.ethlete/design');
  const sampleDir = join(design, 'shop/sample-data');
  const run = (/** @type {string[]} */ ...args) =>
    spawnSync(process.execPath, [script, ...args, '--project', project, '--product', 'shop'], { encoding: 'utf8' });
  try {
    mkdirSync(sampleDir, { recursive: true });
    writeFileSync(join(design, 'config.json'), '{}\n');
    writeFileSync(
      join(sampleDir, 'shapes.ts'),
      'export type Order = { customer: string; status: string; note?: string };\n',
    );
    writeFileSync(
      join(sampleDir, 'orders.ts'),
      "import type { Order } from './shapes';\n\nexport default {\n" +
        "  'a-1': { customer: 'Petra', status: 'offen' },\n  'a-2': { customer: 'Murat', status: 'fertig' },\n" +
        '} satisfies Record<string, Order>;\n',
    );
    const partDir = join(design, 'shop/components/order-list');
    mkdirSync(partDir, { recursive: true });
    writeFileSync(join(partDir, 'direction.component.ts'), 'export default class OrderList {}\n');
    writeFileSync(join(design, 'shop/merged.json'), JSON.stringify({ 'components/order-list': { variant: 'a' } }));
    writeFileSync(
      join(sampleDir, 'parts.json'),
      JSON.stringify({ 'components/order-list': { orders: { shape: 'Order', records: 'orders', list: true } } }),
    );

    const created = run('create', '--layer', 'components', '--name', 'order-card');
    assert.equal(created.status, 0, created.stderr);
    const edited = run('edit', '--part', 'components/order-list');
    assert.equal(edited.status, 0, edited.stderr);
    const waited = run('wait', '--timeout', '1', '--verbose');

    for (const output of [created.stdout, edited.stdout, waited.stdout]) {
      assert.match(
        output,
        /sample-data\/orders\.ts holds 2 Order records \(a-1, a-2\) with fields customer, status, note\?/u,
      );
      assert.match(output, /never from records you invent/u);
      assert.match(output, /sample --product shop --records orders --shape Order --name a-1 --part <layer>\/<name>/u);
    }
    assert.match(edited.stdout, /components\/order-list gets sample data: input orders \(Order\[\] from orders\)/u);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});
