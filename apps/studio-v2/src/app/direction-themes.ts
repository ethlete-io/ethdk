import { Injector, StaticProvider, Type } from '@angular/core';
import { ColorTheme, SurfaceTheme } from '@ethlete/core';
import { themeCss as workspaceThemeCss } from '@ethlete/core/design/theme-css';
import { lastChangeOf } from './direction-changes';
import { DirectionSwitches } from './direction-switches';
import { PartTheme } from './part-cases.types';
import {
  productComponents,
  themeCss as productThemeCss,
  ɵProvideColorThemes,
  ɵProvideSurfaceThemes,
} from './product-sdk';
import { resolvesProductSdk, SdkScope } from './sdk-scope.mjs';
import { bindSwitchValues, componentTypesOf } from './hosted-switches';
import { iconNamesOf, iconsOf } from './own-part';
import { withSampleImportRefusal } from './sample-import.mjs';
import { hostStartValuesOf, loadHostSamples } from './hosted-samples.mjs';
import { loadSampleSwitches, SampleSwitches } from './sample-values';
import { StateTarget, withStateSwitch } from './state-target';
import { ViewLog } from './view-log';
import { DARK_ELEVATED_2_SURFACE, DARK_ELEVATED_SURFACE, DARK_SURFACE, NEUTRAL_LIGHT_SURFACE } from '../surface-themes';
import { NEUTRAL_INK_THEME, SEMANTIC_STAND_IN_THEMES, STAND_IN_ACCENT_THEME } from '../themes';
import {
  cellAccentOf,
  cellThemesOf,
  configSurfaceDefinitionsOf,
  configSurfacesOf,
  isConfigSurfacesEntry,
  isSdkRulesEntry,
  mergedThemesOf,
  surfaceStandInsOf,
  ThemeExports,
  ThemeSet,
  themesOf,
  withColorStandIn,
  withDefaultSurface,
  withSemanticStandIns,
  withSurfaceFallback,
  withSurfaceStandIn,
} from './theme-exports.mjs';

export type DirectionThemes = ThemeSet<ColorTheme, SurfaceTheme> & { surfaceStandIns?: SurfaceTheme[] };

const CELL_FALLBACK = { surface: NEUTRAL_LIGHT_SURFACE, color: NEUTRAL_INK_THEME, semantic: SEMANTIC_STAND_IN_THEMES };

const surfaceStandIns = new Map<string, SurfaceTheme[]>();
const standInSurfaces = new WeakSet<SurfaceTheme>();

const surfaceStandInsFor = (entries: string[]) => {
  const key = entries.find(isConfigSurfacesEntry) ?? '';
  let themes = surfaceStandIns.get(key);
  if (!themes) {
    themes = surfaceStandInsOf(
      configSurfacesOf(entries),
      { dark: [DARK_SURFACE, DARK_ELEVATED_SURFACE, DARK_ELEVATED_2_SURFACE], light: NEUTRAL_LIGHT_SURFACE },
      configSurfaceDefinitionsOf(entries),
    );
    themes.forEach((theme) => standInSurfaces.add(theme));
    surfaceStandIns.set(key, themes);
  }

  return themes;
};

const isCellFallbackSurface = (theme: SurfaceTheme) => theme === CELL_FALLBACK.surface || standInSurfaces.has(theme);

/** The cell fallback: stand-ins for the surfaces the product's config lists, else Studio's neutral light surface. */
const cellFallbackOf = (entries: string[]) => {
  const surfaces = surfaceStandInsFor(entries);

  return surfaces.length ? { ...CELL_FALLBACK, surfaces } : CELL_FALLBACK;
};

const flaggedCopies = new WeakMap<SurfaceTheme, SurfaceTheme>();

const flaggedSurface = (theme: SurfaceTheme, isDefault: boolean) => {
  if (!!theme.isDefault === isDefault) return theme;

  let copy = flaggedCopies.get(theme);
  if (!copy) {
    copy = { ...theme, isDefault };
    flaggedCopies.set(theme, copy);
    flaggedCopies.set(copy, theme);
  }

  return copy;
};

const onConfiguredSurface = (
  themes: Required<ThemeSet<ColorTheme, SurfaceTheme>>,
  { entries, ownThemes = false }: { entries: string[]; ownThemes?: boolean },
): Required<DirectionThemes> => {
  const surfaceStandIns = surfaceStandInsFor(entries);
  const surfaceThemes = withDefaultSurface(
    themes.surfaceThemes,
    configSurfacesOf(entries)[0],
    ownThemes ? undefined : surfaceStandIns[0],
    flaggedSurface,
  );

  return { ...themes, surfaceThemes, surfaceStandIns };
};

const colorStandIns = new Map<string, ColorTheme>();

const colorStandInOf = (name: string) => {
  let theme = colorStandIns.get(name);
  if (!theme) colorStandIns.set(name, (theme = { ...STAND_IN_ACCENT_THEME, name }));

  return theme;
};

/**
 * `themes` with a stand-in for a picked colour or surface name the product lists in its config but no theme part
 * defines.
 */
export const withPickedColor = (
  themes: Required<ThemeSet<ColorTheme, SurfaceTheme>> & DirectionThemes,
  picked: PartTheme | null,
) =>
  withSurfaceStandIn(withColorStandIn(themes, picked?.color, colorStandInOf), picked?.surface, (name) =>
    themes.surfaceStandIns?.find((theme) => theme.name === name),
  );

export type DirectionModule<T = unknown> = ThemeExports<ColorTheme, SurfaceTheme> & {
  default: T;
  switches?: DirectionSwitches;
  ɵhostedChild?: DirectionModule;
  ɵetStateTarget?: StateTarget;
};

export const directionThemeInjector = (themes: DirectionThemes, parent: Injector) => {
  const providers: StaticProvider[] = [];

  if (themes.colorThemes?.length) providers.push(ɵProvideColorThemes(themes.colorThemes));
  if (themes.surfaceThemes?.length) providers.push(ɵProvideSurfaceThemes(themes.surfaceThemes));

  return Injector.create({ providers, parent });
};

declare const STUDIO_V2_SDK_SCOPE: SdkScope;

/** The theme rules for a scope root, written against `:scope`: wrap them in an `@scope`. */
export const directionThemeRules = (themes: DirectionThemes, entry?: string | null) => {
  const themeCss = entry && !resolvesProductSdk(entry, STUDIO_V2_SDK_SCOPE) ? workspaceThemeCss : productThemeCss;
  const key = [
    themeCss === workspaceThemeCss,
    (themes.surfaceThemes ?? []).map(themeIdOf),
    (themes.colorThemes ?? []).map(themeIdOf),
  ].join('|');
  const cached = themeRulesCache.get(key);
  if (cached !== undefined) return cached;

  const rules = themeRulesOf(themeCss, themes);
  if (themeRulesCache.size >= THEME_RULES_CACHE_SIZE) themeRulesCache.clear();
  themeRulesCache.set(key, rules);

  return rules;
};

const THEME_RULES_CACHE_SIZE = 32;
const themeRulesCache = new Map<string, string>();
const themeIds = new WeakMap<object, number>();
let nextThemeId = 0;

const themeIdOf = (theme: object) => {
  let id = themeIds.get(theme);
  if (id === undefined) themeIds.set(theme, (id = nextThemeId++));

  return id;
};

const themeRulesOf = (themeCss: typeof workspaceThemeCss | typeof productThemeCss, themes: DirectionThemes) => {
  const css = [themeCss({ surfaceThemes: themes.surfaceThemes ?? [], colorThemes: themes.colorThemes ?? [] })];

  // The placeholder tokens name the workspace SDK's surface variables, which an older product SDK does not define.
  const fallbacks = themes.surfaceThemes?.filter(isCellFallbackSurface) ?? [];
  if (themeCss !== workspaceThemeCss && fallbacks.length)
    css.push(workspaceThemeCss({ surfaceThemes: fallbacks, colorThemes: [] }));

  return css.join('\n').replaceAll(':root', ':scope');
};

/** A prelude-less `@scope`: the `<style>` holding it must be a child of the element the themes apply to. */
export const directionThemeStyles = (themes: DirectionThemes, entry?: string | null) =>
  parentScoped(directionThemeRules(themes, entry));

const parentScoped = (rules: string) => `@scope {\n${rules}\n}`;

const importThemeParts = (entries: string[]) =>
  Promise.all(
    entries
      .filter((entry) => !isConfigSurfacesEntry(entry) && !isSdkRulesEntry(entry))
      .map((entry) => import(/* @vite-ignore */ `/@fs${entry}`) as Promise<DirectionModule>),
  );

export const loadPartThemes = (entries: string[]) => importThemeParts(entries).then(mergedThemesOf);

/** `themes` without the fallback a cell adds for a product that has no themes of its own. */
export const productThemesOf = (themes: DirectionThemes | null): DirectionThemes | null =>
  themes && {
    colorThemes: themes.colorThemes?.filter(
      (theme) => theme !== CELL_FALLBACK.color && !CELL_FALLBACK.semantic.includes(theme),
    ),
    surfaceThemes: themes.surfaceThemes?.filter((theme) => !isCellFallbackSurface(theme)),
  };

const cellThemesSeen = new Map<string, Required<ThemeSet<ColorTheme, SurfaceTheme>> & DirectionThemes>();

/** The themes `loadCellThemes` last resolved for `entries`, so a re-created cell can theme itself in its first frame. */
export const seenCellThemes = (entries: string[] | null | undefined) =>
  entries ? (cellThemesSeen.get(JSON.stringify(entries)) ?? null) : null;

export const loadCellThemes = (entries: string[]) =>
  loadPartThemes(entries)
    .then((themes) =>
      withSemanticStandIns(withSurfaceFallback(themes, cellFallbackOf(entries)), CELL_FALLBACK.semantic),
    )
    .then((themes) => onConfiguredSurface(themes, { entries }))
    .then((themes) => {
      cellThemesSeen.set(JSON.stringify(entries), themes);

      return themes;
    });

export const partThemeClasses = (theme: PartTheme | null, themes?: DirectionThemes | null) =>
  (['surface', 'color'] as const).flatMap((kind) => {
    const name = kind === 'color' ? cellAccentOf(themes, theme) : theme?.surface;

    return name
      ? [
          `et-${kind}--${name
            .toLowerCase()
            .replace(/\s+/gu, '-')
            .replace(/[^a-z0-9-]/gu, '')}`,
        ]
      : [];
  });

export const timeOf = (iso: string | null | undefined) => (iso ? Date.parse(iso) : 0);

/**
 * Imports a direction (or merged part) entry with the product's theme parts, outside Vite's HMR graph. With a `host`,
 * the host entry is imported instead, its query making its import of the part render this direction; the switches and
 * themes are then the direction's own. With `everyInstance` or a host, `switchTypes` names the direction's components
 * whose every instance takes the switch values. Without a host, `piece` names the export rendered instead of the
 * default one.
 */
export type IconOverrides = { name: string; svg: string }[];

/** The product's own `assets/icons` artwork replaces the SDK icons of that name inside the cell. */
const withIconOverrides = (icons: IconOverrides, parent: Injector) => {
  const { provideIconOverrides } = productComponents as Partial<typeof productComponents>;

  return icons.length && provideIconOverrides
    ? Injector.create({
        providers: [provideIconOverrides(...icons.map(({ name, svg }) => ({ name, data: svg })))],
        parent,
      })
    : parent;
};

const withSamples = (switches: DirectionSwitches | null, samples: SampleSwitches) =>
  Object.keys(samples).length ? { ...switches, ...samples } : switches;

export const loadDirection = (
  params: {
    entry: string;
    host?: { entry: string; query: string } | null;
    changedAt: number;
    productThemes: string[];
    everyInstance?: boolean;
    piece?: string | null;
    iconOverrides?: IconOverrides;
  },
  parentInjector: Injector,
) => {
  const baseInjector = withIconOverrides(params.iconOverrides ?? [], parentInjector);
  const host = params.host ?? null;
  const version = Math.max(params.changedAt, lastChangeOf(params.entry), host ? lastChangeOf(host.entry) : 0);
  const query = [...(version ? [`t=${version}`] : []), ...(host ? [host.query] : [])].join('&');

  const url = `/@fs${host?.entry ?? params.entry}${query ? `?${query}` : ''}`;

  return Promise.all([
    withSampleImportRefusal(
      host?.entry ?? params.entry,
      import(/* @vite-ignore */ url) as Promise<DirectionModule<Type<unknown>>>,
    ),
    importThemeParts(params.productThemes),
    loadHostSamples(loadSampleSwitches, params.entry, host?.entry ?? null),
  ]).then(
    ([module, themeParts, { samples, hostSamples }]) => {
      const own = (host && module.ɵhostedChild) || module;
      parentInjector
        .get(ViewLog)
        .logCellLoad({ entry: params.entry, url, host: host?.entry ?? null, types: componentTypesOf(module) });
      const source = themesOf(own) ? own : module;
      const themes = onConfiguredSurface(cellThemesOf(source, themeParts, cellFallbackOf(params.productThemes)), {
        entries: params.productThemes,
        ownThemes: !!themesOf(source),
      });
      const switchTypes = host || params.everyInstance ? componentTypesOf(own) : null;

      if (switchTypes) bindSwitchValues(switchTypes, host ? module.default : null);

      const piece = !host && params.piece ? module[params.piece as keyof typeof module] : null;
      const stateTarget = switchTypes ? null : (own.ɵetStateTarget ?? null);

      return {
        type: (piece && componentTypesOf({ piece }).length ? piece : module.default) as Type<unknown>,
        themes,
        themeStyles: themes ? directionThemeStyles(themes, params.entry) : null,
        switches: withStateSwitch(withSamples(own.switches ?? null, samples), stateTarget),
        samples,
        hostValues: host ? hostStartValuesOf(hostSamples) : {},
        hostSwitches: host ? (module.switches ?? null) : null,
        stateTarget,
        stateOwners: stateTarget ? componentTypesOf(own) : [],
        switchTypes: switchTypes as Type<unknown>[] | null,
        ownType: own.default as Type<unknown>,
        ownTypes: componentTypesOf(own) as unknown as Type<unknown>[],
        ownIcons: host || params.everyInstance ? iconNamesOf(own) : [],
        icons: iconsOf(own),
        injector: themes ? directionThemeInjector(themes, baseInjector) : baseInjector,
      };
    },
    (error: unknown) => {
      parentInjector.get(ViewLog).log('error', { message: String(error), where: 'load', entry: params.entry });
      throw error;
    },
  );
};

export type LoadedDirection = Awaited<ReturnType<typeof loadDirection>>;
