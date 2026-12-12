import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { sampleCasesOf } from '../src/app/sample-cases.mts';
import { entryPartOf, entrySamplesOf, lazyMediaOf, partSamplesOf, sampleShapesFileOf } from './product-samples.mts';

const withDesignRoot = (run: (designRoot: string) => void) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-samples-'));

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

const writeFilmSamples = (designRoot: string, parts: unknown) => {
  const samples = join(designRoot, 'shop', 'sample-data');
  write(join(samples, 'shapes.ts'), 'export type Film = { title: string; poster: string };');
  write(
    join(samples, 'films.ts'),
    "import poster from './media/a.webp';\nexport default { a: { title: 'A', poster }, b: { title: 'B', poster } };",
  );
  write(join(samples, 'parts.json'), JSON.stringify(parts));

  return samples;
};

test('feeds a part input the named records of its shape, in case order', () =>
  withDesignRoot((designRoot) => {
    const samples = writeFilmSamples(designRoot, {
      'components/film-card': { film: { shape: 'Film', records: 'films', cases: ['b', 'a'] } },
    });

    const { inputs, problems } = partSamplesOf(designRoot, 'shop', 'components/film-card');

    assert.deepEqual(problems, []);
    assert.deepEqual(
      inputs.map(({ version, ...input }) => (assert.ok(version > 0), input)),
      [
        {
          input: 'film',
          shape: 'Film',
          records: 'films',
          entry: join(samples, 'films.ts'),
          cases: ['b', 'a'],
          list: false,
        },
      ],
    );
    assert.deepEqual(partSamplesOf(designRoot, 'shop', 'components/other'), { inputs: [], problems: [] });
  }));

test('takes every record when a mapping names no cases', () =>
  withDesignRoot((designRoot) => {
    writeFilmSamples(designRoot, { 'components/film-card': { film: { shape: 'Film', records: 'films' } } });

    assert.equal(partSamplesOf(designRoot, 'shop', 'components/film-card').inputs[0]?.cases, null);
  }));

test('names a mapping whose records file is missing or whose fields are wrong', () =>
  withDesignRoot((designRoot) => {
    writeFilmSamples(designRoot, {
      'components/film-card': {
        film: { shape: 'Film', records: 'movies' },
        'bad-name': { shape: 'Film', records: 'films' },
        poster: { records: 'films', cases: 'a' },
      },
    });

    const { inputs, problems } = partSamplesOf(designRoot, 'shop', 'components/film-card');

    assert.deepEqual(inputs, []);
    assert.deepEqual(problems, [
      'sample-data/parts.json components/film-card: film: sample-data/movies.ts fehlt.',
      'sample-data/parts.json components/film-card: „bad-name“ ist kein Eingabename.',
      'sample-data/parts.json components/film-card: poster: „shape“ fehlt.',
      'sample-data/parts.json components/film-card: poster: „cases“ ist keine Namensliste.',
    ]);
  }));

test('a product without sample data feeds nothing', () =>
  withDesignRoot((designRoot) => {
    assert.deepEqual(partSamplesOf(designRoot, 'shop', 'components/film-card'), { inputs: [], problems: [] });
  }));

test('finds the part of a sketch direction by its target and of a merged part by its folder', () =>
  withDesignRoot((designRoot) => {
    const sketch = join(designRoot, 'shop', 'sketches', 'components-filmkarte');
    write(join(sketch, 'sketch.json'), JSON.stringify({ target: 'components/film-card' }));
    writeFilmSamples(designRoot, { 'components/film-card': { film: { shape: 'Film', records: 'films' } } });

    const direction = join(sketch, 'a', 'direction.component.ts');
    assert.deepEqual(entryPartOf(designRoot, direction), { product: 'shop', part: 'components/film-card' });
    assert.deepEqual(
      entryPartOf(designRoot, join(designRoot, 'shop', 'components', 'film-card', 'direction.component.ts')),
      {
        product: 'shop',
        part: 'components/film-card',
      },
    );
    assert.equal(entryPartOf(designRoot, join(designRoot, 'shop', 'sample-data', 'films.ts')), null);
    assert.equal(
      entryPartOf(designRoot, join(designRoot, 'sdk', 'components', 'button', 'direction.component.ts')),
      null,
    );
    assert.equal(entryPartOf(designRoot, join(designRoot, '..', 'x', 'a', 'b', 'direction.component.ts')), null);
    assert.equal(entrySamplesOf(designRoot, direction).inputs[0]?.input, 'film');
  }));

test('resolves @samples to the shapes of the importing product only', () =>
  withDesignRoot((designRoot) => {
    const samples = writeFilmSamples(designRoot, {});
    const importer = join(designRoot, 'shop', 'sketches', 'components-card', 'a', 'direction.component.ts');

    assert.equal(sampleShapesFileOf(designRoot, '@samples', importer), join(samples, 'shapes.ts'));
    assert.equal(sampleShapesFileOf(designRoot, '@samples/films', importer), null);
    assert.equal(sampleShapesFileOf(designRoot, '@samples', join(designRoot, 'blog', 'x.ts')), null);
  }));

test('a list input is one case holding every record as an array', () => {
  const sample = { input: 'films', shape: 'Film', records: 'films', entry: '', version: 1, cases: null, list: true };
  const module = { default: { a: { title: 'A' }, b: { title: 'B' } } };

  assert.deepEqual(sampleCasesOf(sample, module, new WeakMap()), [[{ title: 'A' }, { title: 'B' }]]);
  assert.deepEqual(sampleCasesOf({ ...sample, list: false }, module, new WeakMap()), [{ title: 'A' }, { title: 'B' }]);
  assert.deepEqual(sampleCasesOf({ ...sample, cases: ['b'] }, module, new WeakMap()), [[{ title: 'B' }]]);
});

test('a sample module imports its media as URL strings, not as modules', () => {
  const file = '/design/shop/sample-data/films.ts';
  const code = [
    "import type { Film } from './shapes';",
    "import poster from './media/a b.webp';",
    "import clip from '../other/c.mp4';",
    "import data from './data.json';",
    'export default { a: { poster } };',
  ].join('\n');
  const lazy = lazyMediaOf(code, file) ?? '';

  assert.match(lazy, /^const poster = "\/@fs\/design\/shop\/sample-data\/media\/a%20b\.webp";$/mu);
  assert.match(lazy, /^const clip = "\/@fs\/design\/shop\/other\/c\.mp4";$/mu);
  assert.match(lazy, /^import data from '\.\/data\.json';$/mu);
  assert.equal(lazy.split('\n').length, code.split('\n').length);
  assert.equal(lazyMediaOf('export default {};', file), null);
});
