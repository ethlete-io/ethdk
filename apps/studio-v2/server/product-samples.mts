import { existsSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { normalizePath, type Plugin } from 'vite';
import type { PartSamplesReply, SampleInput } from '../src/app/sample-values.ts';
import { designRootOf, readJson, SDK_PRODUCT } from './sketch-actions.mts';
import { isFolderName, sendJson } from './http.mts';

/**
 * A product's sample data: values that come from an API or CMS in the real product. They live in
 * `.ethlete/design/<product>/sample-data/` and reach a part only as an input of a named shape:
 *
 * - `shapes.ts` holds the shape types only (`export type Film = { title: string; poster: string }`). A part imports
 *   them type-only from `@samples`: `import type { Film } from '@samples'`.
 * - `<records>.ts` default-exports the records of one shape by name (`{ '1917': { ... } } satisfies Record<string,
 *   Film>`) and imports its media relatively, e.g. from `./media/`.
 * - `parts.json` maps a part's input to records: `{ "components/film-card": { "film": { "shape": "Film", "records":
 *   "films", "cases": ["1917", "alien"] } } }`. Each named record is one case; without `cases`, every record is one.
 *   With `"list": true` the input is the array of the records (`Film[]`) and the part has one case.
 */
export type SampleInputConfig = { shape: string; records: string; cases?: string[]; list?: boolean };
export type PartsSampleConfig = Record<string, Record<string, SampleInputConfig>>;

export const SAMPLE_DATA_DIR = 'sample-data';
export const SAMPLE_SHAPES = 'shapes.ts';
const PARTS_FILE = 'parts.json';
const PART_ENTRY = 'direction.component.ts';

const sampleDirOf = (designRoot: string, product: string) => join(designRoot, product, SAMPLE_DATA_DIR);

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

const inputProblemsOf = (input: string, config: Partial<SampleInputConfig>) => [
  ...(/^[A-Za-z_$][\w$]*$/u.test(input) ? [] : [`„${input}“ ist kein Eingabename.`]),
  ...(typeof config.shape === 'string' && config.shape ? [] : [`${input}: „shape“ fehlt.`]),
  ...(typeof config.records === 'string' && isFolderName(config.records) ? [] : [`${input}: „records“ fehlt.`]),
  ...(config.cases === undefined || isStringList(config.cases) ? [] : [`${input}: „cases“ ist keine Namensliste.`]),
  ...(config.list === undefined || typeof config.list === 'boolean'
    ? []
    : [`${input}: „list“ ist kein Wahrheitswert.`]),
];

export const partSamplesOf = (designRoot: string, product: string, part: string): PartSamplesReply => {
  const dir = sampleDirOf(designRoot, product);
  const file = join(dir, PARTS_FILE);
  if (!existsSync(file)) return { inputs: [], problems: [] };

  let parts: PartsSampleConfig;
  try {
    parts = readJson<PartsSampleConfig>(file);
  } catch (error) {
    return { inputs: [], problems: [`sample-data/${PARTS_FILE}: ${String(error)}`] };
  }

  const inputs: SampleInput[] = [];
  const problems: string[] = [];

  for (const [input, config] of Object.entries(parts[part] ?? {})) {
    const own = inputProblemsOf(input, config ?? {});
    const entry = own.length ? null : join(dir, `${config.records}.ts`);
    if (entry && !existsSync(entry)) own.push(`${input}: sample-data/${config.records}.ts fehlt.`);
    problems.push(...own.map((problem) => `sample-data/${PARTS_FILE} ${part}: ${problem}`));
    if (own.length || !entry) continue;

    inputs.push({
      input,
      shape: config.shape,
      records: config.records,
      entry,
      version: Math.round(statSync(entry).mtimeMs),
      cases: config.cases ?? null,
      list: config.list === true,
    });
  }

  return { inputs, problems };
};

export const entryPartOf = (designRoot: string, entry: string) => {
  const path = relative(designRoot, entry).split(sep);
  const [product, ...rest] = path;
  if (!product || product === '..' || product === SDK_PRODUCT || rest.at(-1) !== PART_ENTRY) return null;

  if (rest.length === 3 && rest[0] !== 'sketches') return { product, part: `${rest[0]}/${rest[1]}` };
  if (rest.length !== 4 || rest[0] !== 'sketches' || !rest[1]) return null;

  const sketch = join(designRoot, product, 'sketches', rest[1], 'sketch.json');
  const target = existsSync(sketch) ? readJson<{ target?: unknown }>(sketch).target : null;

  return typeof target === 'string' ? { product, part: target } : null;
};

export const entrySamplesOf = (designRoot: string, entry: string): PartSamplesReply => {
  const owner = entryPartOf(designRoot, entry);

  return owner ? partSamplesOf(designRoot, owner.product, owner.part) : { inputs: [], problems: [] };
};

export const sampleShapesFileOf = (designRoot: string, specifier: string, importer: string) => {
  if (specifier !== '@samples') return null;

  const [product] = relative(designRoot, importer).split(sep);
  const file = product && product !== '..' ? join(sampleDirOf(designRoot, product), SAMPLE_SHAPES) : null;

  return file && existsSync(file) ? file : null;
};

const MEDIA_IMPORT =
  /^import\s+([A-Za-z_$][\w$]*)\s+from\s+(['"])(\.{1,2}\/[^'"?#]+\.(?:webp|png|jpe?g|gif|avif|svg|ico|mp4|webm|woff2?))\2;?[ \t]*$/gmu;

const isSampleModule = (designRoot: string, file: string) => {
  const [product, folder] = relative(designRoot, file).split(sep);

  return Boolean(product) && product !== '..' && folder === SAMPLE_DATA_DIR && /\.tsx?$/u.test(file);
};

const mediaUrlOf = (file: string) => `/@fs${normalizePath(file).split('/').map(encodeURIComponent).join('/')}`;

/**
 * Rewrites a sample module's relative media imports to the URL string Vite would serve, so loading the module
 * fetches no media module and the browser loads an image only when a cell draws it.
 */
export const lazyMediaOf = (code: string, file: string) => {
  let rewritten = false;
  const result = code.replace(MEDIA_IMPORT, (_match, name: string, _quote: string, specifier: string) => {
    rewritten = true;

    return `const ${name} = ${JSON.stringify(mediaUrlOf(resolve(dirname(file), specifier)))};`;
  });

  return rewritten ? result : null;
};

export const productSamples = (project: string): Plugin => {
  const designRoot = designRootOf(project);

  return {
    name: 'studio-v2-product-samples',
    enforce: 'pre',
    transform(code, id) {
      const file = id.split('?')[0] ?? id;
      if (this.environment?.mode !== 'dev' || !isSampleModule(designRoot, file)) return null;

      const lazy = lazyMediaOf(code, file);

      return lazy === null ? null : { code: lazy, map: null };
    },
    resolveId(id, importer) {
      return importer ? sampleShapesFileOf(designRoot, id, importer.split('?')[0] ?? importer) : null;
    },
    configureServer(server) {
      server.middlewares.use('/api/product-samples', (req, res, next) => {
        if (req.method !== 'GET') return next();

        const entry = new URL(req.url ?? '', 'http://localhost').searchParams.get('entry') ?? '';

        sendJson(res, 200, entrySamplesOf(designRoot, entry));
      });
    },
  };
};
