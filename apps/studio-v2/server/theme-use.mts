import {
  parseTemplate,
  type TmplAstBoundAttribute,
  TmplAstElement,
  type TmplAstNode,
  TmplAstTemplate,
} from '@angular/compiler';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SurfaceUse, ThemeUse } from '../src/app/axis-rows.mts';
import { mergedPartsOf, mergedPartUsersOf } from './merged-parts.mts';
import { templatesOf } from './source-css.mts';
import { nestedOf } from './sub-sketch-candidates.mts';

const PART_ENTRY = 'direction.component.ts';
const KINDS = { surface: ['etProvideSurface', 'surface'], color: ['etProvideColor', 'color'] } as const;
const PROVIDERS = { surface: 'etProvideSurface', color: 'etProvideColor' } as const;
const INPUT_NAME = /\b([A-Za-z_$][\w$]*)\s*=\s*(?:input|model)(?:\.required)?\s*(?:<[^>]*>)?\(/gu;

const OVERLAY_PANE = /^et\w+Surface$/u;
const SEMANTIC_THEME = /\b([A-Za-z_$][\w$]*)\s*=\s*inject(?:Optional)?Semantic(?:Color)?Theme\(\s*(['"])([\w-]+)\2/gu;

type Kind = keyof typeof KINDS;

/** `null` stands for the base surface or the default colour; `'all'` for a theme set from a value Studio cannot read. */
type Placed = { surface: Map<string, SurfaceUse> | 'all'; color: Set<string | null> | 'all' };

type Placement = { surface: string | undefined; raise: number; color: string | undefined };

const surfacesOf = (...uses: SurfaceUse[]) => new Map(uses.map((use) => [`${use.name ?? ''}+${use.raise}`, use]));

const BASE: Placed = { surface: surfacesOf({ name: null, raise: 0 }), color: new Set([null]) };

const parsedNodesOf = (source: string) =>
  templatesOf(source).flatMap((template) => {
    const { nodes, errors } = parseTemplate(template, PART_ENTRY);

    return errors?.length ? [] : [nodes];
  });

const literalOf = (binding: TmplAstBoundAttribute) => {
  const source = ((binding.value as { source?: string | null }).source ?? '').trim();
  const match = /^(['"])([\w-]+)\1$/u.exec(source);

  return match?.[2] ?? 'all';
};

const providedOf = (node: TmplAstElement | TmplAstTemplate, kind: Kind): string | undefined => {
  const name = PROVIDERS[kind];
  const attribute = node.attributes.find((entry) => entry.name === name);
  if (attribute) return attribute.value.trim() || undefined;

  const bound = node.inputs.find((entry) => entry.name === name);

  return bound ? literalOf(bound) : undefined;
};

const raiseOf = (node: TmplAstElement | TmplAstTemplate) => {
  const has = (name: string) => node.attributes.some((entry) => entry.name === name);
  const fill = node.attributes.find((entry) => entry.name === 'fill')?.value;
  const isFormField = node instanceof TmplAstElement && (node.name === 'et-form-field' || has('etFormField'));

  if (has('etAutoSurface')) return 1;
  if (node instanceof TmplAstTemplate && node.attributes.some(({ name }) => OVERLAY_PANE.test(name))) return 1;
  if (isFormField && fill === 'filled') return 1;

  return isFormField && fill === 'sunken' ? -1 : 0;
};

const matches = (element: TmplAstElement, selector: string) =>
  selector.startsWith('[')
    ? element.attributes.some(({ name }) => `[${name}]` === selector)
    : element.name === selector;

/**
 * The surface and colour each copy of a `selectors` tag sits in within `source`; `undefined` where no provider sets
 * one. `raise` counts the elevation steps the auto-raising elements between that surface and the copy add.
 */
const placementsIn = (source: string, selectors: string[]) => {
  const found: Placement[] = [];
  const visit = (nodes: TmplAstNode[], around: Placement) => {
    for (const node of nodes) {
      const isHost = node instanceof TmplAstElement || node instanceof TmplAstTemplate;
      const surface = isHost ? providedOf(node, 'surface') : undefined;
      const own = isHost
        ? {
            surface: surface ?? around.surface,
            raise: surface === undefined ? around.raise + raiseOf(node) : 0,
            color: providedOf(node, 'color') ?? around.color,
          }
        : around;

      if (node instanceof TmplAstElement && selectors.some((selector) => matches(node, selector))) found.push(own);
      visit(nestedOf(node), own);
    }
  };

  for (const nodes of parsedNodesOf(source)) visit(nodes, { surface: undefined, raise: 0, color: undefined });

  return found;
};

const unionOf = <T,>(first: Set<T> | 'all', second: Set<T> | 'all') =>
  first === 'all' || second === 'all' ? 'all' : new Set([...first, ...second]);

const surfaceUnionOf = (first: Placed['surface'], second: Placed['surface']) =>
  first === 'all' || second === 'all' ? 'all' : new Map([...first, ...second]);

const raisedBy = (surfaces: Placed['surface'], raise: number) =>
  surfaces === 'all' || !raise
    ? surfaces
    : surfacesOf(...[...surfaces.values()].map((use) => ({ name: use.name, raise: use.raise + raise })));

/**
 * The `type`s of the semantic colour themes the part injects, besides one it only forces as a state
 * (`forceColor(errorTheme())`).
 */
export const semanticTypesOf = (source: string) => [
  ...new Set(
    [...source.matchAll(SEMANTIC_THEME)].flatMap(([, name = '', , type = '']) => {
      const reads = source.split(name).length - 2;
      const forced =
        source.split(new RegExp(`forceColor\\(\\s*(?:this\\.)?${name.replace('$', '\\$')}\\b`, 'u')).length - 1;

      return reads > forced ? [type] : [];
    }),
  ),
];

/** The kinds of theme a part picks from one of its own inputs: a provider or `color`/`surface` binding reading it. */
export const themeInputsOf = (source: string): Record<Kind, boolean> => {
  const inputs = [...source.matchAll(INPUT_NAME)].map((match) => match[1] ?? '');
  const reads = (expression: string) =>
    inputs.some((name) => new RegExp(`(?<![\\w$.])${name.replace('$', '\\$')}\\s*\\(`, 'u').test(expression));
  const picked = { surface: false, color: false };
  const visit = (nodes: TmplAstNode[]) => {
    for (const node of nodes) {
      if (node instanceof TmplAstElement || node instanceof TmplAstTemplate)
        for (const binding of node.inputs)
          for (const kind of ['surface', 'color'] as const)
            if (
              (KINDS[kind] as readonly string[]).includes(binding.name) &&
              reads((binding.value as { source?: string | null }).source ?? '')
            )
              picked[kind] = true;
      visit(nestedOf(node));
    }
  };

  for (const nodes of parsedNodesOf(source)) visit(nodes);

  return picked;
};

/**
 * The themes the merged parts of `product` are placed in by their users: a user's `etProvideSurface`/`etProvideColor`
 * around the part's tag, else the themes the user itself is placed in. A part without users sits on the base only.
 */
export const placedThemesOf = (designRoot: string, product: string) => {
  const users = mergedPartUsersOf(designRoot, product);
  const selectors = new Map(
    mergedPartsOf(designRoot, product).map(({ part, exports }) => [
      part,
      exports.flatMap(({ isDefault, selector }) => (!isDefault && selector ? [selector] : [])),
    ]),
  );
  const sources = new Map<string, string>();
  const sourceOf = (part: string) => {
    const file = join(designRoot, product, part, PART_ENTRY);
    if (!sources.has(part)) sources.set(part, existsSync(file) ? readFileSync(file, 'utf8') : '');

    return sources.get(part) ?? '';
  };
  const placed = new Map<string, Placed>();
  const placedOf = (part: string, seen: ReadonlySet<string>): Placed => {
    const known = placed.get(part);
    if (known) return known;

    const own = (users.get(part) ?? []).filter((user) => !seen.has(user));
    if (!own.length) return BASE;

    let result: Placed = { surface: new Map(), color: new Set() };
    for (const user of own) {
      const inherited = () => placedOf(user, new Set([...seen, part]));
      const copies = placementsIn(sourceOf(user), selectors.get(part) ?? []);

      for (const copy of copies.length ? copies : [{ surface: undefined, raise: 0, color: undefined }])
        result = {
          surface: surfaceUnionOf(
            result.surface,
            copy.surface === undefined
              ? raisedBy(inherited().surface, copy.raise)
              : copy.surface === 'all'
                ? 'all'
                : surfacesOf({ name: copy.surface, raise: copy.raise }),
          ),
          color: unionOf(
            result.color,
            copy.color === undefined ? inherited().color : copy.color === 'all' ? 'all' : new Set([copy.color]),
          ),
        };
    }
    if (!seen.size) placed.set(part, result);

    return result;
  };

  return (part: string) => placedOf(part, new Set());
};

const colorNamesOf = (placed: Placed['color'], picked: boolean): string[] | 'all' =>
  picked || placed === 'all' ? 'all' : [...placed].filter((name): name is string => !!name);

/** The theme use of a part placed as `placed` whose source is `source`. */
export const themeUseOf = (placed: Placed, source: string): ThemeUse => {
  const picked = themeInputsOf(source);

  return {
    surfaces: picked.surface || placed.surface === 'all' ? 'all' : [...placed.surface.values()],
    colors: colorNamesOf(placed.color, picked.color),
    colorTypes: semanticTypesOf(source),
  };
};

/** The theme use of a rebuilt part from the themes its consumer's cases draw it in. */
export const scopedThemeUseOf = (themes: { surface: string | null; color: string | null }[], source: string) =>
  themeUseOf(
    {
      surface: surfacesOf(...themes.map(({ surface }) => ({ name: surface, raise: 0 }))),
      color: new Set(themes.map(({ color }) => color)),
    },
    source,
  );
