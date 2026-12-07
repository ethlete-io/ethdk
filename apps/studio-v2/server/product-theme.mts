import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const THEMES_EXPORT = /\bexport\s+const\s+themes\b/u;
const PART_ENTRY = 'direction.component.ts';

export const exportsThemes = (source: string) => THEMES_EXPORT.test(source);

export const productThemeEntriesOf = (designRoot: string, product: string): string[] => {
  const file = join(designRoot, product, 'merged.json');

  if (!existsSync(file)) return [];

  return Object.keys(JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>)
    .map((part) => join(designRoot, product, part, PART_ENTRY))
    .filter((entry) => existsSync(entry) && exportsThemes(readFileSync(entry, 'utf8')));
};

type ThemeCss = (themes: { surfaceThemes: unknown[]; colorThemes: unknown[] }) => string;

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

const declarationsOf = (css: string) =>
  new Map([...css.matchAll(/(--[\w-]+)\s*:\s*([^;{}]*)/gu)].map(([, name = '', value = '']) => [name, value.trim()]));

export const declaredVarsOf = (css: string) => new Set(declarationsOf(css).keys());

export type ThemeVars = { defined: ReadonlySet<string>; channels: ReadonlySet<string> };

export const themeVarsFromCss = (css: string): ThemeVars => {
  const declarations = declarationsOf(css);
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

export const themeVarsOf = async (themeCssModule: string | null): Promise<ThemeVars> => {
  if (!themeCssModule) return { defined: new Set(), channels: new Set() };

  const { themeCss } = (await import(pathToFileURL(themeCssModule).href)) as { themeCss: ThemeCss };

  return themeVarsFromCss(themeCss(SAMPLE_THEMES));
};
