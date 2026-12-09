import { writeDesignFile } from './system/design-file';
import { existsSync, mkdirSync } from 'fs';
import { IncomingMessage } from 'http';
import { dirname, relative } from 'path';
import { jsonLayoutOf } from './json-layout';
import { configPathOf, DesignConfig, DesignProduct, readConfig } from './design-config';
import { isBuiltInBase } from './system/base';
import { argsOf } from './system/sketch/cli-args';
import {
  COLOR_SCHEMES,
  ColorScheme,
  colorsSkeletonOf,
  groundSurfaceOf,
  isHexColor,
} from './system/sketch/colors-skeleton';
import { LAYERS } from './system/layers';
import { productDirOf } from './system/product';
import { pruneDeletedAppFiles } from './system/prune-deleted-app-files';
import DEFAULT_PRODUCT_PRESETS from './product-presets.json';

export const PRODUCT_PATH = '/__design/product';

export const PRODUCT_BASE_PATH = '/__design/product-base';

const FROM_PROJECT_KEYS = ['styles', 'head', 'providers', 'themes'] as const;

const COLORS_PART = 'foundations/colors';

/**
 * Writes a product's `config.json` entry and its empty layer folders, plus a colors foundation when `colors`, `accent`
 * or `ground` is given; answers with why it refused, or null.
 */
export const createProduct = (options: {
  target: string;
  name: string;
  base?: string | null;
  fromProject?: string | null;
  colors?: string | null;
  accent?: string | null;
  ground?: string | null;
  source?: string | null;
}): string | null => {
  const { target, name, base, fromProject, colors, accent, ground, source } = options;

  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) return `BAD NAME "${name}" - use lowercase letters, digits and dashes.`;
  if (colors && !COLOR_SCHEMES.includes(colors as ColorScheme)) {
    return `BAD COLORS "${colors}" - use ${COLOR_SCHEMES.join(', ')}.`;
  }
  if (accent && !isHexColor(accent)) return `BAD ACCENT "${accent}" - use a hex colour like #e50914.`;
  if (ground && !isHexColor(ground)) return `BAD GROUND "${ground}" - use a hex colour like #0b0f16.`;
  if (ground && colors && colors !== 'both' && groundSurfaceOf(ground) !== colors) {
    return `BAD GROUND "${ground}" - it is a ${groundSurfaceOf(ground)} ground, and --colors ${colors} draws no ${groundSurfaceOf(ground)} surface.`;
  }

  const config: DesignConfig = readConfig(target) ?? {};
  const dir = productDirOf({ target, product: name });

  if (config.products?.[name] || existsSync(dir)) {
    return `PRODUCT EXISTS - ${name} is declared in config.json or its folder exists; nothing was changed.`;
  }

  const entry: DesignProduct = {};

  if (fromProject) {
    const project = config.projects?.[fromProject];

    if (!project) {
      return `NO PROJECT "${fromProject}" - config.json declares ${Object.keys(config.projects ?? {}).join(', ') || 'none'}.`;
    }

    for (const key of FROM_PROJECT_KEYS) {
      if (project[key] !== undefined) Object.assign(entry, { [key]: project[key] });
    }
  }

  if (base) entry.base = base;
  else
    entry.presets = Object.fromEntries(
      Object.entries(DEFAULT_PRODUCT_PRESETS).map(([key, size]) => [key, { ...size }]),
    );

  if (colors === 'light' || colors === 'dark') entry.schemes = [colors];
  if (accent) entry.accent = accent;
  if (source) entry.source = source;

  const scheme = (colors as ColorScheme | null | undefined) ?? 'both';

  if (colors || accent || ground) {
    entry.seeded = { [COLORS_PART]: { colors: scheme, ...(accent ? { accent } : {}), ...(ground ? { ground } : {}) } };
  }

  const configPath = configPathOf(target);

  mkdirSync(dirname(configPath), { recursive: true });
  writeDesignFile(configPath, jsonLayoutOf({ ...config, products: { ...config.products, [name]: entry } }));

  for (const layer of LAYERS) mkdirSync(`${dir}/${layer}`, { recursive: true });

  if (!base) writeDesignFile(`${dir}/fixtures.ts`, '');

  if (colors || accent || ground) {
    const skeleton = colorsSkeletonOf({ scheme, accent, ground });

    mkdirSync(`${dir}/${COLORS_PART}`, { recursive: true });

    for (const [file, source] of Object.entries(skeleton.files)) {
      writeDesignFile(`${dir}/${COLORS_PART}/${file}`, source);
    }
  }

  return null;
};

const setProductKey = (options: {
  target: string;
  name: string;
  key: 'base' | 'accent' | 'source';
  value: string;
}): string | null => {
  const { target, name, key, value } = options;
  const config: DesignConfig = readConfig(target) ?? {};
  const entry = config.products?.[name];

  if (!entry) {
    return `NO PRODUCT "${name}" - config.json declares ${Object.keys(config.products ?? {}).join(', ') || 'none'}.`;
  }

  const { [key]: _previous, ...rest } = entry;
  const next: DesignProduct = value === 'none' ? rest : { ...rest, [key]: value };

  writeDesignFile(configPathOf(target), jsonLayoutOf({ ...config, products: { ...config.products, [name]: next } }));

  return null;
};

/**
 * Sets or, with `none`, removes the `base` of a declared product in `config.json`; answers with why it refused, or null.
 */
export const setProductBase = (options: { target: string; name: string; base: string }): string | null =>
  setProductKey({ target: options.target, name: options.name, key: 'base', value: options.base });

/**
 * Sets or, with `none`, removes the chosen `accent` of a declared product in `config.json`; answers with why it refused, or null.
 */
export const setProductAccent = (options: { target: string; name: string; accent: string }): string | null => {
  const { accent } = options;

  if (accent !== 'none' && !isHexColor(accent))
    return `BAD ACCENT "${accent}" - use a hex colour like #e50914, or none.`;

  return setProductKey({ target: options.target, name: options.name, key: 'accent', value: accent });
};

/**
 * Sets or, with `none`, removes the `source` design of a declared product in `config.json`; answers with why it refused, or null.
 */
export const setProductSource = (options: { target: string; name: string; source: string }): string | null =>
  setProductKey({ target: options.target, name: options.name, key: 'source', value: options.source });

/**
 * `et design product new <name> [--base <path|@ethlete/components>] [--from-project <name>] [--colors light|dark|both] [--accent <#hex>] [--ground <#hex>] [--source <path>]` writes the
 * product's `config.json` entry and its empty layer folders. `--colors`, `--accent` and `--ground` start its colors foundation
 * with those surfaces, that primary colour and that page background, and the accent is recorded as the product's binding primary; `--colors` defaults to both.
 * `et design product set <name> --base <path|@ethlete/components|none>` changes the base of an existing product, `--accent <#hex|none>` its accent,
 * `--source <path|none>` the source design its sketches must record the cases of.
 */
export const designProduct = (options: { target: string; argv: string[]; invocation: string }) => {
  const { target, argv, invocation } = options;
  const usage = [
    `USAGE ${invocation} product new <name> [--base <path|@ethlete/components>] [--from-project <name>] [--colors light|dark|both] [--accent <#hex>] [--ground <#hex>] [--source <path>]`,
    `      ${invocation} product set <name> --base <path|@ethlete/components|none>`,
    `      ${invocation} product set <name> --accent <#hex|none>`,
    `      ${invocation} product set <name> --source <path|none>`,
    `      ${invocation} product prune <name>`,
  ].join('\n');
  const args = argsOf(argv, {
    values: ['--base', '--from-project', '--colors', '--accent', '--ground', '--source'],
    switches: [],
  });

  if (typeof args === 'string') {
    console.error(`${args}\n${usage}`);

    return 2;
  }

  const [verb, name] = args.positional;

  if ((verb !== 'new' && verb !== 'set' && verb !== 'prune') || !name || args.positional.length > 2) {
    console.error(usage);

    return 1;
  }

  if (verb === 'prune') {
    const productDir = productDirOf({ target, product: name });

    if (Object.keys(args.values).length > 0 || !existsSync(productDir)) {
      console.error(usage);

      return 1;
    }

    const dropped = pruneDeletedAppFiles({ root: target, productDir });

    dropped.forEach((line) => console.log(`dropped: ${line}`));
    console.log(`${dropped.length} deleted app file entries dropped from ${name}.`);

    return 0;
  }

  if (verb === 'set') {
    const base = args.values['--base'];
    const accent = args.values['--accent'];
    const source = args.values['--source'];

    if ((!base && !accent && !source) || Object.keys(args.values).length > 1) {
      console.error(usage);

      return 1;
    }

    const refused = base
      ? setProductBase({ target, name, base })
      : source
        ? setProductSource({ target, name, source })
        : setProductAccent({ target, name, accent: accent ?? '' });

    if (refused) {
      console.error(refused);

      return 1;
    }

    if (base) console.log(base === 'none' ? `${name} inherits from no base.` : `${name} inherits from ${base}.`);
    else if (source)
      console.log(
        source === 'none'
          ? `${name} has no source design.`
          : `${name} is drawn from ${source}: sketch ready refuses a sketch without recorded cases.`,
      );
    else console.log(accent === 'none' ? `${name} has no chosen accent.` : `${name} keeps ${accent} as its primary.`);

    return 0;
  }

  const base = args.values['--base'] ?? null;
  const fromProject = args.values['--from-project'] ?? null;

  const colors = args.values['--colors'] ?? 'both';
  const accent = args.values['--accent'] ?? null;
  const ground = args.values['--ground'] ?? null;
  const source = args.values['--source'] ?? null;

  const refused = createProduct({ target, name, base, fromProject, colors, accent, ground, source });

  if (refused) {
    console.error(refused);

    return 1;
  }

  console.log(`Created product ${name}.`);

  return 0;
};

const jsonBodyOf = async (request: IncomingMessage): Promise<Record<string, unknown> | null> => {
  const chunks: Buffer[] = [];

  for await (const chunk of request) chunks.push(Buffer.from(chunk as Uint8Array));

  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');

    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};

/**
 * POST `/__design/product` with `{ name, base?, colors?, accent?, ground? }` creates a product as `et design product new` does, `colors` defaulting to both. `base` names
 * another product of the checkout, or `@ethlete/components`. Answers 201 with `{ name }`, or 400/409 with `{ error }`.
 */
export const newProductAnswer = async (options: { target: string; request: IncomingMessage }) => {
  const { target, request } = options;

  if (request.method !== 'POST') return { status: 405, body: { error: 'POST only' } };

  const body = await jsonBodyOf(request);
  const name = typeof body?.['name'] === 'string' ? body['name'].trim() : '';
  const stringOf = (key: string) => {
    const value = body?.[key];

    return typeof value === 'string' && value !== '' ? value : null;
  };
  const base = stringOf('base');

  if (!name) return { status: 400, body: { error: 'A name is required.' } };

  const config = readConfig(target) ?? {};
  const builtIn = base !== null && isBuiltInBase(base);
  const baseConfig = base && !builtIn ? config.products?.[base] : undefined;

  if (base && !builtIn && !baseConfig) return { status: 400, body: { error: `NO PRODUCT "${base}" to inherit from.` } };
  if (baseConfig?.base) {
    return { status: 400, body: { error: `"${base}" inherits from another product, so it can not be a base.` } };
  }

  const refused = createProduct({
    target,
    name,
    base: base ? (builtIn ? base : relative(target, productDirOf({ target, product: base }))) : null,
    colors: stringOf('colors') ?? 'both',
    accent: stringOf('accent'),
    ground: stringOf('ground'),
  });

  if (refused) return { status: refused.startsWith('PRODUCT EXISTS') ? 409 : 400, body: { error: refused } };

  return { status: 201, body: { name } };
};

/**
 * POST `/__design/product-base` with `{ name, base }` sets the base of an existing product as `et design product set` does;
 * `none` removes it. Answers 200 with `{ name, base }`, or 400 with `{ error }`.
 */
export const productBaseAnswer = async (options: { target: string; request: IncomingMessage }) => {
  const { target, request } = options;

  if (request.method !== 'POST') return { status: 405, body: { error: 'POST only' } };

  const body = await jsonBodyOf(request);
  const name = typeof body?.['name'] === 'string' ? body['name'] : '';
  const base = typeof body?.['base'] === 'string' ? body['base'] : '';

  if (!name || !base) return { status: 400, body: { error: 'A name and a base are required.' } };

  const refused = setProductBase({ target, name, base });

  if (refused) return { status: 400, body: { error: refused } };

  return { status: 200, body: { name, base } };
};
