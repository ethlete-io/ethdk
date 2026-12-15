import { build, buildSync, type BuildOptions } from 'esbuild';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import {
  configSurfacesEntryOf,
  sdkRulesEntryOf,
  mergedThemesOf,
  type SurfaceDefinition,
  surfaceDefinitionsOf,
  type ThemeExports,
  themesOf,
} from '../src/app/theme-exports.mts';
import { exportsThemes, mergedNamesOf } from './merged-parts.mts';
import { sdkClassRulesOf } from './sdk-deviations.mts';
import { cssOf } from './source-css.mts';

export { exportsThemes } from './merged-parts.mts';

const PART_ENTRY = 'direction.component.ts';

/** A change sketch's folder and the merged part each of its directions rewrites. */
export type ChangedParts = { sketchRoot: string; parts: { part: string; direction: string }[] };

const changedPartFileOf = (part: string, file: string, changed?: ChangedParts) => {
  const direction = changed?.parts.find((entry) => entry.part === part)?.direction;
  const changedFile = changed && direction ? join(changed.sketchRoot, direction, PART_ENTRY) : null;

  return changedFile && existsSync(changedFile) ? changedFile : file;
};

/** The product's theme part files; with `changed`, a theme part the change rewrites is read from its direction. */
export const productThemeEntriesOf = (designRoot: string, product: string, changed?: ChangedParts): string[] =>
  mergedNamesOf(designRoot, product).flatMap(({ part, file, isTheme }) =>
    isTheme ? [changedPartFileOf(part, file, changed)] : [],
  );

const configuredSurfacesOf = (designRoot: string, product: string): string[] => {
  const file = join(designRoot, 'config.json');
  if (!existsSync(file)) return [];
  const config = JSON.parse(readFileSync(file, 'utf8')) as {
    products?: Record<string, { themes?: { surface?: unknown } } | undefined>;
  };
  const surface = config.products?.[product]?.themes?.surface;

  return Array.isArray(surface) ? surface.filter((name): name is string => typeof name === 'string') : [];
};

const definitionCache = new Map<string, { mtime: number; definitions: SurfaceDefinition[] }>();

const definitionsOfThemeFile = (file: string): SurfaceDefinition[] => {
  if (!exportsThemes(readFileSync(file, 'utf8'))) return [];
  try {
    return surfaceDefinitionsOf(themesOf(themeExportsSyncOf(file))?.surfaceThemes ?? []);
  } catch {
    return [];
  }
};

const surfaceDefinitionsInFile = (file: string): SurfaceDefinition[] => {
  const mtime = statSync(file).mtimeMs;
  const cached = definitionCache.get(file);
  if (cached?.mtime === mtime) return cached.definitions;

  const definitions = definitionsOfThemeFile(file);
  definitionCache.set(file, { mtime, definitions });

  return definitions;
};

const sortedDirsOf = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => join(dir, entry.name))
        .sort()
    : [];

/**
 * The surface definitions the product's open sketches draw: the colour scheme and elevation of each surface a
 * direction exports, the first direction's where several define one name.
 */
export const sketchSurfaceDefinitionsOf = (designRoot: string, product: string): SurfaceDefinition[] => {
  const definitions = new Map<string, SurfaceDefinition>();
  for (const sketch of sortedDirsOf(join(designRoot, product, 'sketches')))
    for (const direction of sortedDirsOf(sketch)) {
      const file = join(direction, PART_ENTRY);
      if (!existsSync(file)) continue;
      for (const definition of surfaceDefinitionsInFile(file))
        if (!definitions.has(definition.name)) definitions.set(definition.name, definition);
    }

  return [...definitions.values()];
};

/**
 * The rules the merged foundations parts put on an SDK class in `@layer components`, as one stylesheet; with `changed`,
 * a foundations part the change rewrites is read from its direction. The rules `sdkDeviationsOf` lists.
 */
export const productSdkRulesOf = (designRoot: string, product: string, changed?: ChangedParts): string => {
  const rules = mergedNamesOf(designRoot, product)
    .filter(({ part }) => part.startsWith('foundations/'))
    .map(({ part, file }) => changedPartFileOf(part, file, changed))
    .filter((file) => existsSync(file))
    .flatMap((file) => sdkClassRulesOf(cssOf(readFileSync(file, 'utf8')).join('\n')).map(({ rule }) => rule));

  return rules.length ? `@layer components {\n${rules.join('\n')}\n}` : '';
};

/**
 * The theme part files a cell imports, each with its last write as `?t=`: the browser keeps an imported module for
 * the page's lifetime, so an unchanged URL would keep the theme of before a merge. The surfaces the product's config
 * lists follow as a config-surfaces entry with their definitions, the cell's stand-in while no theme part registers
 * a surface.
 */
export const productThemeImportsOf = (designRoot: string, product: string, changed?: ChangedParts): string[] => {
  const surfaces = configuredSurfacesOf(designRoot, product);
  const definitions = surfaces.length
    ? sketchSurfaceDefinitionsOf(designRoot, product).filter(({ name }) => surfaces.includes(name))
    : [];

  const sdkRules = productSdkRulesOf(designRoot, product, changed);

  return [
    ...productThemeEntriesOf(designRoot, product, changed).map(
      (file) => `${file}?t=${Math.trunc(statSync(file).mtimeMs)}`,
    ),
    ...(surfaces.length ? [configSurfacesEntryOf(surfaces, definitions)] : []),
    ...(sdkRules ? [sdkRulesEntryOf(sdkRules)] : []),
  ];
};

type Themes = { surfaceThemes: unknown[]; colorThemes: unknown[] };
type ThemeCss = (themes: Themes) => string;

const SAMPLE_RGB = '0 0 0';
const sampleSwatch = () => ({ color: { default: SAMPLE_RGB }, onColor: { default: SAMPLE_RGB } });
const SAMPLE_THEMES = {
  surfaceThemes: [
    {
      name: 'sample',
      type: 'dark',
      elevation: 0,
      isDefault: true,
      background: SAMPLE_RGB,
      color: SAMPLE_RGB,
      colorMuted: SAMPLE_RGB,
      colorSubtle: SAMPLE_RGB,
      border: SAMPLE_RGB,
      tint: SAMPLE_RGB,
    },
  ],
  colorThemes: [
    {
      name: 'sample',
      isDefault: true,
      primary: { ...sampleSwatch(), inkColor: { default: SAMPLE_RGB } },
      secondary: sampleSwatch(),
      tertiary: sampleSwatch(),
    },
  ],
};

export const themeCssModuleOf = (projectRoot: string, workspaceRoot: string) =>
  [
    join(projectRoot, 'node_modules', '@ethlete', 'core', 'design', 'theme-css.js'),
    join(workspaceRoot, 'libs', 'core', 'design', 'theme-css.ts'),
  ].find((file) => existsSync(file)) ?? null;

const customPropertiesOf = (css: string) =>
  new Map([...css.matchAll(/(--[\w-]+)\s*:\s*([^;{}]*)/gu)].map(([, name = '', value = '']) => [name, value.trim()]));

export const declaredVarsOf = (css: string) => new Set(customPropertiesOf(css).keys());

const SCALE_VAR = /^--et-(?:spacing|radius-[a-z0-9]+|font-family(?:-heading)?)$/u;

export const SDK_SCALE_VARS = [
  '--et-spacing',
  ...['xs', 'sm', 'md', 'lg', 'xl', 'full'].map((step) => `--et-radius-${step}`),
  '--et-font-family',
  '--et-font-family-heading',
];

/** The values the SDK components fall back to for a spacing or radius var no foundation part declares yet. */
export const SDK_SCALE_FALLBACKS: Readonly<Record<string, string>> = {
  '--et-spacing': '0.4rem',
  '--et-radius-xs': '0.2rem',
  '--et-radius-sm': '0.4rem',
  '--et-radius-md': '0.6rem',
  '--et-radius-lg': '0.8rem',
  '--et-radius-xl': '1.2rem',
  '--et-radius-full': '9999px',
};

const scaleDeclarationsOf = (file: string) =>
  [...customPropertiesOf(cssOf(readFileSync(file, 'utf8')).join('\n'))].filter(([name]) => SCALE_VAR.test(name));

/** The `--et-spacing`, `--et-radius-*` and `--et-font-family*` values one part file declares. */
export const scaleVarsOfPart = (file: string): Record<string, string> =>
  existsSync(file) ? Object.fromEntries(scaleDeclarationsOf(file)) : {};

/**
 * The `--et-spacing`, `--et-radius-*` and `--et-font-family*` values the merged foundations parts declare; a later part
 * wins. With `changed`, a foundations part the change rewrites is read from its direction.
 */
export const productScaleVarsOf = (
  designRoot: string,
  product: string,
  changed?: ChangedParts,
): Record<string, string> =>
  Object.fromEntries(
    mergedNamesOf(designRoot, product)
      .filter(({ part }) => part.startsWith('foundations/'))
      .map(({ part, file }) => changedPartFileOf(part, file, changed))
      .filter((file) => existsSync(file))
      .flatMap((file) => scaleDeclarationsOf(file)),
  );

export type ThemeVars = { defined: ReadonlySet<string>; channels: ReadonlySet<string> };

export const themeVarsFromCss = (css: string): ThemeVars => {
  const declarations = customPropertiesOf(css);
  const isChannel = (value: string, seen: Set<string>): boolean => {
    const reference = /^var\((--[\w-]+)\)$/u.exec(value)?.[1];

    if (!reference) return value === SAMPLE_RGB;
    if (seen.has(reference)) return false;

    return isChannel(declarations.get(reference) ?? '', seen.add(reference));
  };

  return {
    defined: new Set(declarations.keys()),
    channels: new Set([...declarations].filter(([, value]) => isChannel(value, new Set())).map(([name]) => name)),
  };
};

export const themeVarsOf = async (
  themeCssModule: string | null,
  themes: Themes = SAMPLE_THEMES,
): Promise<ThemeVars> => {
  if (!themeCssModule) return { defined: new Set(), channels: new Set() };

  const { themeCss } = (await import(/* @vite-ignore */ pathToFileURL(themeCssModule).href)) as { themeCss: ThemeCss };

  return themeVarsFromCss(themeCss(themes));
};

const themeBuildOptionsOf = (entry: string) => {
  const source = ts.createSourceFile(entry, readFileSync(entry, 'utf8'), ts.ScriptTarget.Latest, true);
  const themeSource = source.statements
    .filter((statement) => !ts.isClassDeclaration(statement) || !ts.getDecorators(statement)?.length)
    .map((statement) => statement.getFullText(source))
    .join('');
  const { outputText } = ts.transpileModule(themeSource, {
    fileName: entry,
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
  });

  return {
    stdin: { contents: outputText, resolveDir: dirname(entry), sourcefile: entry },
    bundle: true,
    format: 'iife',
    globalName: 'themePart',
    write: false,
  } satisfies BuildOptions;
};

const themeExportsFromBundle = (entry: string, bundle: string | undefined) =>
  JSON.parse(
    runInNewContext(
      `${bundle}\nJSON.stringify({ themes: themePart.themes, surfaceThemes: themePart.surfaceThemes, colorThemes: themePart.colorThemes })`,
      undefined,
      {
        filename: entry,
        timeout: 1000,
        contextCodeGeneration: { strings: false, wasm: false },
      },
    ) as string,
  ) as ThemeExports;

export const themeExportsOf = async (entry: string): Promise<ThemeExports> => {
  const { outputFiles } = await build(themeBuildOptionsOf(entry));

  return themeExportsFromBundle(entry, outputFiles[0]?.text);
};

const themeExportsSyncOf = (entry: string): ThemeExports => {
  const { outputFiles } = buildSync(themeBuildOptionsOf(entry));

  return themeExportsFromBundle(entry, outputFiles[0]?.text);
};

const interactionRole = 'Interaction (mix only, e.g. color-mix 12-20%)';
export const surfaceTokensByRole = [
  ['Background', ['--et-surface-background', '--et-surface-background-solid', '--et-surface-next-background']],
  [
    'Text',
    [
      '--et-surface-text',
      '--et-surface-color-solid',
      '--et-surface-text-muted',
      '--et-surface-color-muted-solid',
      '--et-surface-text-subtle',
      '--et-surface-color-subtle-solid',
    ],
  ],
  ['Border', ['--et-surface-border', '--et-surface-border-solid']],
  [interactionRole, ['--et-surface-tint', '--et-surface-interaction-solid']],
] as const;
export const accentTokens = [
  '--et-tone-fill',
  '--et-tone-on-fill',
  '--et-tone-text',
  '--et-theme-color-primary-solid',
  '--et-theme-color-on-primary-solid',
  '--et-theme-color-ink-solid',
];

const utilityNameOf = (token: string) => token.replace(/^--et-/u, '').replace(/^theme-color-/u, '');

/**
 * The Tailwind utility names a drawing can use, one line each, from the `productThemeTokenLines` it follows; every
 * class exists in the drawing stylesheet.
 */
export const drawingUtilityLines = (tokenLines: readonly string[]) => {
  const listed = (token: string) => tokenLines.some((line) => line.includes(`${token},`) || line.endsWith(token));
  const examples = [
    ['bg', '--et-surface-background'],
    ['text', '--et-surface-text'],
    ['border', '--et-surface-border'],
    ['bg', '--et-surface-tint'],
    ['bg', '--et-tone-fill'],
    ['text', '--et-tone-on-fill'],
  ].flatMap(([prefix, token]) => (token && listed(token) ? [`${prefix}-${utilityNameOf(token)}`] : []));
  const radius = SDK_SCALE_VARS.filter((name) => name.startsWith('--et-radius-')).map((name) =>
    name.slice('--et-radius-'.length),
  );

  return [
    'Utilities (Tailwind, use them first; write own styles only where no utility reaches):',
    `Colours: bg-<name>, text-<name>, border-<name> with <name> = a token above without --et-${
      examples.length ? `, e.g. ${examples.join(', ')}` : ''
    }; Tailwind default colours (red-500) do not exist`,
    'Spacing: p-<n>, px-<n>, m-<n>, gap-<n>, w-<n> ... with n x --et-spacing (p-4 = calc(var(--et-spacing) * 4))',
    `Radius: ${radius.map((step) => `rounded-${step}`).join(', ')}`,
    'Fonts: font-sans (body), font-heading',
    `States: hover:, focus-visible:, active: variants${listed('--et-surface-tint') ? ', e.g. hover:bg-surface-tint' : ''}`,
  ];
};

type ProductThemeOptions = { designRoot: string; product: string; themeCssModule: string | null };

export const productThemeTokenLines = async ({ designRoot, product, themeCssModule }: ProductThemeOptions) => {
  const entries = productThemeEntriesOf(designRoot, product);
  if (!entries.length || !themeCssModule) return [];

  const themes = mergedThemesOf(await Promise.all(entries.map(themeExportsOf))) ?? {
    surfaceThemes: [],
    colorThemes: [],
  };
  const { defined } = await themeVarsOf(themeCssModule, themes);
  const { channels } = await themeVarsOf(themeCssModule);
  const roles: ReadonlyArray<readonly [string, readonly string[]]> = themes.colorThemes.length
    ? [...surfaceTokensByRole, ['Accent', accentTokens]]
    : surfaceTokensByRole;

  const scale = Object.entries(productScaleVarsOf(designRoot, product));
  const spacing = scale.find(([name]) => name === '--et-spacing');
  const radius = scale.filter(([name]) => name.startsWith('--et-radius-'));
  const fonts = scale.filter(([name]) => name.startsWith('--et-font-family'));

  return [
    ...roles.flatMap(([role, tokens]) => {
      const available = tokens.filter((token) => defined.has(token) && !channels.has(token));
      if (available.length) return [`${role}: ${available.join(', ')}`];

      return role === interactionRole ? [`${role}: none defined`] : [];
    }),
    ...(spacing ? [`Spacing: --et-spacing = ${spacing[1]} (use calc(var(--et-spacing) * n))`] : []),
    ...(radius.length ? [`Radius: ${radius.map(([name, value]) => `${name} = ${value}`).join(', ')}`] : []),
    ...(fonts.length ? [`Fonts: ${fonts.map(([name, value]) => `${name} = ${value}`).join(', ')}`] : []),
  ];
};
