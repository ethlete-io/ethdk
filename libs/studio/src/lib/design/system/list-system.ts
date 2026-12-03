import { existsSync, readFileSync } from 'fs';
import { dirname, extname, relative, resolve, sep } from 'path';
import { Interaction, INTERACTIONS } from '../force-interactions';
import { DesignColorScheme, DesignPreset, DesignSeed } from '../design-config';
import { ruleProblemsOf } from './check-system';
import { partsReachedFrom, partUsersOf } from './imports';
import { Problem } from './problem';
import { isCompositionPart } from './rules/composition';
import { partKeyOf, PartOrigin, ResolvedPart, ResolvedProduct } from './resolve-product';
import { openDirectEditPartsOf, readMergeDecision } from './sketch/merged-parts';
import { readSlowCache } from './slow-checks';
import { changedStatesSinceMergeOf, problemStatesOf } from './state-marks';
import { partLinkOf } from './sketch/part-definition';
import { SystemModules } from './system-modules';
import { drawnStateNamesOf, ownStylesheetOf } from './unchanged-rows';
import { unusedBasePartsOf } from './unused-base-parts';

export const SYSTEM_PATH = '/__design/system';

/** With this query parameter `GET /__design/system` answers the product names only, in listing order. */
export const SYSTEM_NAMES_PARAM = 'names';

export type ListedPart = {
  layer: string;
  name: string;
  origin: PartOrigin;
  /** The part's module file, relative to the workspace. */
  file: string;
  /** The app component file the part's `implements` names, relative to the workspace. */
  implements?: string;
  note: string | null;
  /** The model ids that drew the part, written by the last sketch merge; empty when none is known. */
  madeBy: string[];
  /** The id of the part the part's design names as its family, when it does. */
  family?: string;
  states: string[];
  /** The sentence each state declares in `describe`, by state name; a state without one is missing. */
  descriptions?: Record<string, string>;
  /** The container widths the part is drawn at, when it declares valid ones. */
  widths?: number[];
  /** The interactions the part is drawn in besides rest, in the order it declares them. */
  interactions: Interaction[];
  /** Set on a part that declares no control of its own and is no page: it draws no interaction columns. */
  composition?: true;
  /** The motions the part declares between its states, without their `play`. */
  motions?: Record<string, ListedMotion>;
  /** The states the part draws as one table in rest, when it declares a `grid` that places any. */
  grid?: ListedGrid;
  /** The groups of the part's states in the order it declares them, each with the known states it names first. */
  groups?: ListedGroup[];
  /** The pages that import the part, directly or through another part: of its own product, and of each product that draws it as its base part. */
  usedIn: PageUse[];
  /** The keys of the product's parts that import the part directly. */
  usedBy: string[];
  /** Set on a base part that no part of the product imports, directly, through other parts, or through its `@ethlete/<lib>/design` module. */
  unusedInProduct?: true;
  /** Whether the part changed since its last sketch merge while no open sketch holds it. */
  changedOutsideSketch: boolean;
  /** The `product new` options the part was written from as a start, while no sketch merge has picked it. */
  seeded?: DesignSeed;
  /** The states a problem is placed at, when any is. */
  problemStates?: string[];
  /** The states whose picture differs from the one the part's last sketch merge accepted, when any is known to. */
  changedStates?: string[];
  problems: Problem[];
};

export type ListedMotion = { from: string; to: string; at?: number[]; interrupt?: number; viewTransition?: boolean };

export type ListedGrid = { columns: string[]; rows: string[]; cells: { row: string; column: string; state: string }[] };

export type ListedGroup = { label: string; states: string[] };

export type PageUse = { product: string; part: string };

export type ListedProduct = {
  name: string;
  base: string | null;
  /** The product's declared logo as a data URL; null when it declares none or the file is unreadable. */
  logo: string | null;
  presets: Record<string, DesignPreset>;
  schemes: DesignColorScheme[];
  themes: { surface: string[]; color: string[] };
  parts: ListedPart[];
  problems: Problem[];
};

const LOGO_TYPES: Record<string, string> = { '.svg': 'image/svg+xml', '.png': 'image/png' };

const logoOf = (target: string, logo: string | undefined) => {
  const type = logo ? LOGO_TYPES[extname(logo).toLowerCase()] : undefined;
  const file = logo ? resolve(target, logo) : '';

  if (!logo || !type || !existsSync(file)) return null;

  return `data:${type};base64,${readFileSync(file).toString('base64')}`;
};

/** Answers with the module of a part file as one product draws it. */
export type PartLoader = (options: { file: string; product: string }) => Promise<unknown>;

type PartModule = {
  default?: {
    note?: unknown;
    madeBy?: unknown;
    family?: unknown;
    states?: unknown;
    describe?: unknown;
    widths?: unknown;
    interactions?: unknown;
    grid?: unknown;
    groups?: unknown;
    motions?: unknown;
  };
};

const motionsOf = (motions: unknown): Pick<ListedPart, 'motions'> => {
  if (!isRecord(motions)) return {};

  const listed = Object.entries(motions).flatMap(([name, motion]): [string, ListedMotion][] => {
    if (!isRecord(motion) || typeof motion['from'] !== 'string' || typeof motion['to'] !== 'string') return [];

    const { at, interrupt, viewTransition } = motion;

    return [
      [
        name,
        {
          from: motion['from'],
          to: motion['to'],
          ...(Array.isArray(at) ? { at: at.filter((time): time is number => typeof time === 'number') } : {}),
          ...(typeof interrupt === 'number' ? { interrupt } : {}),
          ...(typeof viewTransition === 'boolean' ? { viewTransition } : {}),
        },
      ],
    ];
  });

  return listed.length > 0 ? { motions: Object.fromEntries(listed) } : {};
};

const descriptionsOf = (describe: unknown, states: string[]): Pick<ListedPart, 'descriptions'> => {
  if (!isRecord(describe)) return {};

  const listed = states.flatMap((state) => {
    const sentence = describe[state];

    return typeof sentence === 'string' && sentence.trim() ? [[state, sentence.trim()] as const] : [];
  });

  return listed.length > 0 ? { descriptions: Object.fromEntries(listed) } : {};
};

const seededOf = (product: ResolvedProduct, part: ResolvedPart) => {
  const seeded = part.origin === 'base' ? undefined : product.config.seeded?.[partKeyOf(part)];

  return seeded && !readMergeDecision(product.dir, partKeyOf(part)) ? { seeded } : {};
};

const madeByOf = (madeBy: unknown) =>
  Array.isArray(madeBy) ? madeBy.filter((author): author is string => typeof author === 'string' && author !== '') : [];

const widthsOf = (widths: unknown) =>
  Array.isArray(widths) &&
  widths.length > 0 &&
  widths.every((width) => typeof width === 'number' && Number.isFinite(width) && width > 0)
    ? { widths: widths as number[] }
    : {};

const isInteraction = (name: unknown): name is Interaction => INTERACTIONS.some((known) => known === name);

const interactionsOf = (interactions: unknown): Interaction[] =>
  Array.isArray(interactions) ? [...new Set(interactions.filter(isInteraction))] : [];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The cells of a declared grid that name a listed column and a known state, each state in its first cell only. */
export const gridOf = (grid: unknown, states: string[]): Pick<ListedPart, 'grid'> => {
  if (!isRecord(grid) || !Array.isArray(grid['columns']) || !isRecord(grid['rows'])) return {};

  const columns = [...new Set(grid['columns'].filter((column): column is string => typeof column === 'string'))];
  const placed = new Set<string>();
  const cells = Object.entries(grid['rows']).flatMap(([row, cellsOfRow]) =>
    isRecord(cellsOfRow)
      ? columns.flatMap((column) => {
          const state = cellsOfRow[column];

          if (typeof state !== 'string' || !states.includes(state) || placed.has(state)) return [];

          placed.add(state);

          return [{ row, column, state }];
        })
      : [],
  );

  if (cells.length === 0) return {};

  return { grid: { columns, rows: [...new Set(cells.map((cell) => cell.row))], cells } };
};

/** The declared groups with a string label, each with the known states no earlier group names; empty groups are left out. */
export const groupsOf = (groups: unknown, states: string[]): Pick<ListedPart, 'groups'> => {
  if (!Array.isArray(groups)) return {};

  const placed = new Set<string>();
  const listed = groups.flatMap((group): ListedGroup[] => {
    if (!isRecord(group) || typeof group['label'] !== 'string' || !Array.isArray(group['states'])) return [];

    const members = group['states'].filter(
      (state): state is string => typeof state === 'string' && states.includes(state) && !placed.has(state),
    );

    members.forEach((state) => placed.add(state));

    return members.length > 0 ? [{ label: group['label'], states: [...new Set(members)] }] : [];
  });

  return listed.length > 0 ? { groups: listed } : {};
};

const pageReachOf = (system: SystemModules) =>
  system.products().flatMap((name) => {
    const product = system.productOf(name);

    if (!product) return [];

    const tokenParts = new Set(product.tokens);
    const tokens = product.parts.filter((part) => tokenParts.has(partKeyOf(part)));

    return product.parts
      .filter((part) => part.layer === 'pages')
      .map((page) => ({
        use: { product: name, part: partKeyOf(page) },
        files: new Set([...partsReachedFrom({ product, from: page }), ...tokens].map((part) => part.file)),
      }));
  });

const implementsOf = (options: { target: string; source: string }) => {
  const link = partLinkOf(options.source);
  const path = link.kind === 'component' ? link.path : link.kind === 'route' ? link.component : null;

  return path === null ? {} : { implements: relative(options.target, resolve(options.target, path)) };
};

const belongsTo = (part: ResolvedPart, problem: Problem) =>
  problem.file === part.file || problem.file.startsWith(`${dirname(part.file)}${sep}`);

/** The note, state names and their sentences, widths, interactions and grid a part module declares, or the problem that kept it from loading. */
export const readPartModule = async (options: {
  part: Pick<ResolvedPart, 'file'> & Partial<Pick<ResolvedPart, 'cssSource'>>;
  product: string;
  load: PartLoader;
  errorLocationOf?: (error: Error) => string | undefined;
}) => {
  const { part, product, load } = options;

  try {
    const loaded = ((await load({ file: part.file, product })) as PartModule).default;
    const states = loaded?.states;

    if (!states || typeof states !== 'object') {
      return {
        note: null,
        madeBy: [],
        states: [],
        interactions: [],
        problem: 'default-exports no definePart({ note, states, render })',
      };
    }

    const names = await drawnStateNamesOf(loaded, part.cssSource ?? ownStylesheetOf(part.file));

    return {
      note: typeof loaded.note === 'string' ? loaded.note : null,
      madeBy: madeByOf(loaded.madeBy),
      ...(typeof loaded.family === 'string' && loaded.family !== '' ? { family: loaded.family } : {}),
      states: names,
      ...descriptionsOf(loaded.describe, names),
      ...widthsOf(loaded.widths),
      interactions: interactionsOf(loaded.interactions),
      ...gridOf(loaded.grid, names),
      ...groupsOf(loaded.groups, names),
      ...motionsOf(loaded.motions),

      problem: null,
    };
  } catch (error) {
    const problemLocation = error instanceof Error ? options.errorLocationOf?.(error) : undefined;

    return {
      note: null,
      madeBy: [],
      states: [],
      interactions: [],
      problem: error instanceof Error ? error.message : String(error),
      ...(problemLocation ? { problemLocation } : {}),
    };
  }
};

/**
 * Each named product of a workspace with its own theme names and its resolved parts: where each
 * comes from, its note, the names of its states, and the problems the rules and the loading of its
 * module find in it. Base parts draw under the product's themes, so a base's themes are not inherited.
 * Problem files are relative to the workspace.
 */
export const listSystem = async (options: {
  target: string;
  system: SystemModules;
  products: string[];
  load: PartLoader;
  problemsOf?: (name: string, product: ResolvedProduct) => Problem[] | Promise<Problem[]>;
  /** Receives one line per phase: the page reach, the reads and rules of each product, the part module loads, and the whole listing. */
  log?: (line: string) => void;
}): Promise<ListedProduct[]> => {
  const { target, system, products, load, problemsOf = (_name, product) => ruleProblemsOf(product), log } = options;
  const startedAt = performance.now();
  const msSinceStart = () => `${Math.round(performance.now() - startedAt)} ms`;
  const timed = <T>(promise: Promise<T>, line: () => string) => {
    if (log)
      void promise.then(
        () => log(line()),
        () => undefined,
      );

    return promise;
  };
  const modules: Promise<unknown>[] = [];
  const relativeTo = (problem: Problem) => ({ ...problem, file: relative(target, problem.file) });
  const pages = pageReachOf(system);

  log?.(`system page reach ${msSinceStart()}`);
  const usedInOf = (part: ResolvedPart) => pages.filter(({ files }) => files.has(part.file)).map(({ use }) => use);

  const listed = Promise.all(
    products.flatMap((name) => {
      const product = system.productOf(name);

      if (!product) return [];

      const ruled = timed(Promise.resolve(problemsOf(name, product)), () => `system rules ${name} ${msSinceStart()}`);
      const changedOutsideSketch = new Set(openDirectEditPartsOf(product));
      const changedStates = changedStatesSinceMergeOf({ target, product });
      const unused = unusedBasePartsOf(product);
      const users = partUsersOf(product);
      const slow = readSlowCache(product);

      log?.(`system reads ${name} ${msSinceStart()}`);

      return [
        (async (): Promise<ListedProduct> => {
          const loading = product.parts.map((part) => ({
            part,
            module: readPartModule({ part, product: name, load }),
          }));

          modules.push(...loading.map(({ module }) => module));
          timed(
            Promise.all(loading.map(({ module }) => module)),
            () => `system part modules ${name} ${loading.length} ${msSinceStart()}`,
          );
          const problems = await ruled;

          return {
            name,
            base: product.config.base ?? null,
            logo: logoOf(target, product.config.logo),
            presets: product.presets,
            schemes: product.schemes,
            themes: { surface: product.config.themes?.surface ?? [], color: product.config.themes?.color ?? [] },
            parts: await Promise.all(
              loading.map(async ({ part, module }) => {
                const { note, madeBy, states, interactions, problem, ...layout } = await module;
                const own = problems.filter((found) => belongsTo(part, found));
                const problemStates = problemStatesOf(states, [...own, ...(slow[partKeyOf(part)]?.problems ?? [])]);
                const changed = changedStates.get(partKeyOf(part));

                return {
                  layer: part.layer,
                  name: part.name,
                  origin: part.origin,
                  file: relative(target, part.file),
                  ...implementsOf({ target, source: part.source }),
                  note,
                  madeBy,
                  states,
                  ...layout,
                  interactions,
                  ...(isCompositionPart(part) ? { composition: true as const } : {}),
                  usedIn: usedInOf(part),
                  usedBy: [...(users.get(partKeyOf(part)) ?? [])],
                  ...(unused.has(partKeyOf(part)) ? { unusedInProduct: true as const } : {}),
                  changedOutsideSketch: changedOutsideSketch.has(partKeyOf(part)),
                  ...seededOf(product, part),
                  ...(problemStates.length > 0 ? { problemStates } : {}),
                  ...(changed ? { changedStates: changed } : {}),
                  problems: [...own, ...(problem ? [{ rule: 'LOAD', file: part.file, message: problem }] : [])].map(
                    relativeTo,
                  ),
                };
              }),
            ),
            problems: problems.filter((found) => !product.parts.some((part) => belongsTo(part, found))).map(relativeTo),
          };
        })(),
      ];
    }),
  );

  timed(Promise.all(modules), () => `system part modules ${modules.length} ${msSinceStart()}`);

  return timed(listed, () => `system total ${msSinceStart()}`);
};
