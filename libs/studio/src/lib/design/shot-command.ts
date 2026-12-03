import { writeDesignFile } from './system/design-file';
import { mkdirSync } from 'fs';
import { AddressInfo } from 'net';
import { dirname, resolve } from 'path';
import { changedCropsOf, changedSharesOf, contactSheetOf, pngSizeOf, SheetCell } from './contact-sheet';
import { configOf, argsOf, oneProductOf } from './system/sketch/cli-args';
import { createDesignServer } from './serve';
import { DesignConfig } from './design-config';
import { workRootOf } from './work-root';
import { INTERACTIONS } from './force-interactions';
import { extractSketchAt } from './sketch-at';
import { productDirOf } from './system/product';
import { partKeyOf, ResolvedProduct } from './system/resolve-product';
import { findSketch, parseTarget, rejectionOf, Sketch, SketchRejection } from './system/sketch/sketch';
import { noteStep } from './run-deadline';
import { recordShotViewed, shotFileOf } from './system/sketch/viewed-shots';
import { BUILT_VARIANT } from './system/sketch/undesigned-sketch';
import { EDIT_OLD } from './system/sketch/edit-old-base';
import { isEditSketch } from './system/sketch/merged-parts';
import { shownSketchRowsOf, SketchFrameRow } from './sketch-frame-set';
import { defaultFrameOf, sameAsRestOf, SketchPartLoader, unchangedForFoldOf } from './system/sketch/unchanged-states';
import { createPartShooter, cropOf, drawParamsOf, isSchemeFlag, PartAddress } from './shot';
import { partsReachedFrom } from './system/imports';
import { gridOf, ListedGrid } from './system/list-system';
import { createSystemModules, productModuleIdOf, SketchVariant } from './system/system-modules';
import { hostPagesOf } from './system/sketch/host-shots';
import { createDrawQueue, ThumbUnavailableError } from './thumb';
import { BoxOf } from './variant-diff';
import { unstableCellsOf, unstableReportOf } from './unstable-cells';
import { WarmDraw } from './warm-draw';

export const SHOT_USAGE = `shot <layer>/<name>[@<sketch>] --states [--variants [--all-states] [--round <key>[,<key>...]] [--variant <name>[,<name>...]] [--all] [--at <commit>] [--diff-props] [--in <layer>/<name>]] [--state <name>[,<name>...]] [--interaction <${INTERACTIONS.join('|')}>] [--preset <preset> | --width <px>] [--scale <1-4>] [--crop <x,y,width,height> | --crop changed] [--product <name>] [--surface <name>] [--color <name>] [--scheme <light|dark>] [--out <file>]`;

/** The state names a shot of a part can draw: every state it defines, so the grid's interaction cells of an unchanged row draw too. */
export const shotStateNamesOf = async (definition: unknown): Promise<string[]> => {
  const states =
    typeof definition === 'object' && definition !== null ? (definition as { states?: unknown }).states : null;

  return typeof states === 'object' && states !== null && !Array.isArray(states) ? Object.keys(states) : [];
};

export type Axis = { label: string; sketch: SketchVariant | null; defaultState?: string; base?: true };

/** The row the other rows compare with: the `base` variant of an edit sketch, else the merged part. */
export const baseRowOf = (rows: Axis[]) => {
  const base = rows.findIndex((axis) => axis.base);

  return base !== -1 ? base : rows.findIndex((axis) => axis.sketch === null);
};

type Plan = { label: string; address: PartAddress; absent?: true };

type DrawnCell = { cell: SheetCell; notice?: string };

const viewOf = (address: PartAddress) => (address.scrollEnd ? `${address.state}-end` : address.state);

export type ComparedRow = { axis: Axis; names: string[]; unchanged: string[]; sameAsRest?: Record<string, string> };

const frameRowOf = ({ axis, names, unchanged, sameAsRest = {} }: ComparedRow): SketchFrameRow => ({
  key: axis.sketch ? axis.sketch.variant : 'current',
  shots: names.map((state) => ({
    state,
    changed: axis.sketch ? !unchanged.includes(state) : false,
    ...(Object.keys(sameAsRest).includes(state) ? { sameAsRest: true } : {}),
  })),
});

/** The states each listed row of a `--states --variants` shot draws: the fold the Studio sketch view applies. */
export const shownStatesOf = (options: { listed: ComparedRow[]; hidden?: ComparedRow[] }) => {
  const { listed, hidden = [] } = options;
  const shown = shownSketchRowsOf({ listed: listed.map(frameRowOf), hidden: hidden.map(frameRowOf) });

  return new Map(
    listed.map(({ axis }, index) => [axis, new Set(shown[index]?.shots.map((shot) => shot.state))] as const),
  );
};

export const NEW_STATE_NOTE = 'New state - no merged version';

/**
 * The sheet with a row after each variant row that marks, per state, the pixels the variant changes from the merged
 * row; headed by a note that the part is new when there is no merged row. A cell of `props` at the place of a variant
 * cell is the merged part drawn with that variant's state props, and replaces the merged cell in the comparison. A row
 * with a grid in `grids` is laid out by it, each grid row followed by its diff row.
 */
export const withDiffRows = (options: {
  rows: Axis[];
  plan: Plan[][];
  sheet: SheetCell[][];
  props?: SheetCell[][];
  grids?: (ListedGrid | undefined)[];
}): SheetCell[][] => {
  const { rows, plan, sheet, props, grids } = options;
  const mergedIndex = baseRowOf(rows);
  const vs = ` vs ${rows[mergedIndex]?.base ? rows[mergedIndex]?.label : 'merged'}`;
  const compares = mergedIndex !== -1 && rows.length > 1;
  const mergedStates = new Set(
    (plan[mergedIndex] ?? []).flatMap((entry) => (entry.absent ? [] : [viewOf(entry.address)])),
  );
  const merged = new Map(
    (plan[mergedIndex] ?? []).flatMap((entry, index) => {
      const cell = sheet[mergedIndex]?.[index];

      return cell && 'png' in cell ? [[viewOf(entry.address), cell] as const] : [];
    }),
  );

  const diffOf = (rowIndex: number, index: number): SheetCell | null => {
    const cell = sheet[rowIndex]?.[index];
    const entry = plan[rowIndex]?.[index];
    const state = entry ? viewOf(entry.address) : '';
    const before = merged.get(state);

    if (!cell || !('png' in cell)) return null;
    if (!mergedStates.has(state)) return { label: `${cell.label}${vs}`, note: 'new state' };

    const own = props?.[rowIndex]?.[index];

    if (own) {
      const label = `${cell.label}${vs} with its props`;

      if ('png' in own) return { label, before: own.png, after: cell.png, over: cell.label };

      return { label, note: 'error' in own ? own.error : 'not drawn' };
    }

    if (!before) return null;

    const markupDiffers = before.markup !== undefined && cell.markup !== undefined && before.markup !== cell.markup;

    return {
      label: `${cell.label}${vs}`,
      before: before.png,
      after: cell.png,
      over: cell.label,
      ...(markupDiffers ? { markupDiffers } : {}),
    };
  };

  const laidOut = sheet.flatMap((row, rowIndex) => {
    const grid = grids?.[rowIndex];
    const cells = plan[rowIndex] ?? [];
    const groups: (number | EmptyGridCell)[][] = grid
      ? gridRowsOf(cells, grid).map((group) => group.map((cell) => ('empty' in cell ? cell : cells.indexOf(cell))))
      : [row.map((_, index) => index)];

    return groups.flatMap((group) => {
      const drawn = group.flatMap((index): SheetCell[] =>
        typeof index !== 'number' ? [{ label: index.empty, note: 'not drawn' }] : row[index] ? [row[index]] : [],
      );
      const diffs =
        compares && rowIndex !== mergedIndex
          ? group.flatMap((index) => {
              if (typeof index !== 'number') return [];

              const diff = diffOf(rowIndex, index);

              return diff ? [diff] : [];
            })
          : [];

      return diffs.length > 0 ? [drawn, diffs] : [drawn];
    });
  });

  return mergedIndex === -1 ? [[{ label: 'merged', note: 'new part, nothing to compare with' }], ...laidOut] : laidOut;
};

/** The frame a shot draws: an asked preset, width or interaction wins, the rest is the ready rules' `defaultFrameOf`. */
export const shotFrameOf = (options: {
  asked: { preset: string | null; width: number | null; interaction: string | null };
  widths: unknown;
  presets: string[] | null;
}) => {
  const { asked, widths, presets } = options;
  const frame = defaultFrameOf({ widths, interactions: undefined }, presets);
  const preset = asked.preset ?? (asked.width === null ? frame.preset : null);

  return {
    preset,
    width: asked.width ?? (preset ? null : frame.width),
    interaction: asked.interaction ?? frame.interaction,
  };
};

/**
 * Rows of cells: one row per variant when `variants` is set, else one row; one column per state when `states` is set,
 * or per state of `only` in its order.
 * Without a width or a preset in `base`, a row is drawn at the width `widthOf` gives for it.
 */
export const planOf = (options: {
  base: Omit<PartAddress, 'state' | 'sketch'>;
  rows: Axis[];
  statesOf: (axis: Axis) => string[];
  scrollsOf?: (axis: Axis) => string[];
  widthOf?: (axis: Axis) => number | null;
  states: boolean;
  state: string | null;
  only?: string[];
}): Plan[][] => {
  const { base, rows, statesOf, scrollsOf, widthOf, states, state, only } = options;
  const all = [...new Set(rows.flatMap(statesOf))];
  const columns = states ? (only ? only.filter((name) => all.includes(name)) : all) : [state ?? ''];

  return rows.map((axis) => {
    const own = statesOf(axis);
    const width = base.width ?? (base.preset ? null : (widthOf?.(axis) ?? null));
    const defaultState = own.find((name) => name === axis.defaultState) ?? own[0] ?? '';

    return columns.flatMap((column) => {
      const name = states ? column : (state ?? defaultState);

      if (states && !own.includes(name)) return [];

      const absent = !states && state !== null && axis.sketch === null && !own.includes(name) && all.includes(name);
      const label = [axis.label, states || axis.sketch === null ? name : ''].filter(Boolean).join(' / ');
      const address = { ...base, width, state: name, sketch: axis.sketch };
      const end = states && (scrollsOf?.(axis) ?? []).includes(name);

      return [
        { label, address, ...(absent ? { absent: true as const } : {}) },
        ...(end ? [{ label: `${label}-end`, address: { ...address, scrollEnd: true } }] : []),
      ];
    });
  });
};

export type EmptyGridCell = { empty: string };

/**
 * One sheet row per row of the part's grid, after a row of the states the grid leaves out. A grid row keeps an
 * `{ empty: '<row> <column>' }` cell for each column it draws no state in.
 */
export const gridRowsOf = (row: Plan[], grid: ListedGrid): (Plan | EmptyGridCell)[][] => {
  const byState = new Map(row.map((cell) => [viewOf(cell.address), cell]));
  const gridded = new Set(grid.cells.map((cell) => cell.state));
  const rest = row.filter((cell) => !gridded.has(viewOf(cell.address)));
  const rows = grid.rows.map((name) =>
    grid.columns.map((column) => {
      const state = grid.cells.find((cell) => cell.row === name && cell.column === column)?.state;

      return (state === undefined ? undefined : byState.get(state)) ?? { empty: `${name} ${column}` };
    }),
  );

  return [rest, ...rows].filter((cells) => cells.some((cell) => !('empty' in cell)));
};

/**
 * The open sketch a shot of `<part>[@<name>]` draws: the one with that name, else the unnamed one, else the only one on
 * the part; `undefined` when none fits, and a refusal naming the `<part>@<name>` targets when several named ones do.
 */
export const sketchHoldingOf = <T extends Pick<Sketch, 'target' | 'targets'>>(
  sketches: T[],
  requested: string,
): T | undefined | string => {
  const [part = '', name] = requested.split('@');
  const holders = sketches.filter((sketch) => sketch.targets.includes(part));
  const named = holders.find((sketch) => sketch.target.split('@')[1] === name);

  if (named) return named;
  if (name !== undefined) return undefined;
  if (holders.length < 2) return holders[0];

  return `${part} has ${holders.length} open sketches - name one: ${holders.map((sketch) => `${part}@${sketch.target.split('@')[1]}`).join(', ')}`;
};

/**
 * Why `--in <page>` cannot draw a sketch: the product has no such part, or the part neither is a sketch target nor
 * reaches one through its imports or a tokens stylesheet of the product; `null` when the page shows the sketch.
 */
export const inPageRefusalOf = (options: {
  product: ResolvedProduct;
  sketch: Pick<Sketch, 'target' | 'targets'>;
  page: string;
}): string | null => {
  const { product, sketch, page } = options;
  const host = product.parts.find((candidate) => partKeyOf(candidate) === page);

  if (!host) return `--in ${page}: product "${product.name}" has no part "${page}"`;

  const reached = new Set([page, ...partsReachedFrom({ product, from: host }).map(partKeyOf), ...product.tokens]);

  if (sketch.targets.some((part) => reached.has(part))) return null;

  return `--in ${page}: ${page} does not embed ${sketch.targets.join(', ')} (not imported, directly or through another part, and not a tokens part of product "${product.name}")`;
};

const rejectedLabelOf = (variant: string, rejection: SketchRejection | undefined) => {
  if (!rejection) return variant;
  if (rejection.status !== 'withdrawn') return `${variant} rejected`;

  return `${variant} withdrawn by agent${rejection.reason ? `: ${rejection.reason}` : ''}`;
};

export const rowsOf = (options: {
  part: string;
  variants: string[] | null;
  merged: boolean;
  rejected?: Record<string, SketchRejection>;
  sketchTarget?: string;
  builtState?: string;
  editOld?: string;
}): Axis[] => {
  const { part, variants, merged, rejected = {}, sketchTarget = part, builtState, editOld } = options;

  if (!variants) return [{ label: '', sketch: null }];

  const base = editOld !== undefined && variants.includes(editOld) ? editOld : undefined;

  return [
    ...(merged && !base ? [{ label: 'merged', sketch: null }] : []),
    ...variants.map((variant) => ({
      label: rejectedLabelOf(variant, rejected[variant]),
      sketch: { target: sketchTarget, variant },
      ...(variant === BUILT_VARIANT && builtState ? { defaultState: builtState } : {}),
      ...(variant === base ? { base: true as const } : {}),
    })),
  ];
};

/**
 * The variants of a sketch that a shot draws: all of them, or only those in the named rounds and among the named
 * variants. A variant its agent withdrew draws only with `all` or when `variants` names it. A string names a round or
 * a variant the sketch does not have, or says that none is left.
 */
export const shownVariantsOf = (options: {
  sketch: Pick<Sketch, 'variants' | 'rounds' | 'variantInfo'> & Partial<Pick<Sketch, 'rejections'>>;
  rounds: string[];
  variants: string[];
  all?: boolean;
}): string[] | string => {
  const { sketch, rounds, variants, all = false } = options;
  const withdrawn = (name: string) => rejectionOf(sketch, name)?.status === 'withdrawn';
  const known = sketch.rounds.map((round) => round.key);
  const unknownRounds = rounds.filter((key) => !known.includes(key));
  const unknownVariants = variants.filter((name) => !sketch.variants.includes(name));

  if (unknownRounds.length > 0) return `no round ${unknownRounds.join(', ')} (rounds: ${known.join(', ')})`;
  if (unknownVariants.length > 0)
    return `no variant ${unknownVariants.join(', ')} (variants: ${sketch.variants.join(', ')})`;

  const shown = sketch.variants.filter(
    (name) =>
      (rounds.length === 0 || rounds.includes(sketch.variantInfo[name]?.round ?? '')) &&
      (variants.length === 0 || variants.includes(name)),
  );
  const visible = all || variants.length > 0 ? shown : shown.filter((name) => !withdrawn(name));

  if (visible.length === 0 && shown.length > 0)
    return `only variants its agent withdrew (${shown.join(', ')}) - pass --all to draw them`;

  return visible.length > 0 ? visible : `no variant is in round ${rounds.join(', ')} and named ${variants.join(', ')}`;
};

/** The diff lines of the sheet, a line per new state, and the PNG path last. */
export const shotReportOf = (options: { out: string; diffs: string[]; sheet: SheetCell[][] }) => [
  ...options.diffs,
  ...options.sheet.flatMap((row) =>
    row.flatMap((cell) =>
      'note' in cell && / vs \S+(?: with its props)?$/u.test(cell.label) ? [`${cell.label}: ${cell.note}`] : [],
    ),
  ),
  options.out,
];

/**
 * The product a shot draws: the one `--product` names or the only one the config declares, else the only product
 * with an open sketch on the part, else the only product with the part.
 */
export const shotProductOf = (options: {
  target: string;
  config: DesignConfig;
  asked: string | undefined;
  part: string;
}): ResolvedProduct | string => {
  const { target, config, asked, part } = options;
  const declared = Object.keys(config.products ?? {});
  const parsed = parseTarget(part);

  if (asked !== undefined || declared.length < 2 || typeof parsed === 'string')
    return oneProductOf({ target, config, asked });

  const sketched = declared.filter(
    (product) => findSketch({ productDir: productDirOf({ target, product }), product, sketch: parsed }) !== null,
  );
  const system = createSystemModules({ target, config });
  const holders =
    sketched.length > 0 ? sketched : declared.filter((product) => system.partOf({ product, part: partKeyOf(parsed) }));

  return oneProductOf({ target, config, asked: holders.length === 1 ? holders[0] : undefined });
};

const CROP_CHANGED = 'changed';

/** The reason a combination of shot flags is refused, naming the flags, or null when it is valid. */
export const shotRefusalOf = (options: {
  part: string | undefined;
  extra: string[];
  states: boolean;
  variants: boolean;
  asked: string[];
  values: Record<string, string | undefined>;
  diffProps: boolean;
  onlyRounds: string[];
  onlyVariants: string[];
  width: number | null;
  preset: string | null;
  scale: number;
  interaction: string | null;
  cropChanged: boolean;
}): string | null => {
  const { part, extra, states, variants, asked, values, diffProps, onlyRounds, onlyVariants, width, preset } = options;
  const { scale, interaction, cropChanged } = options;

  if (!part) return 'shot needs a <layer>/<name> part';
  if (extra.length > 0) return `shot takes one <layer>/<name> part, got ${[part, ...extra].join(', ')}`;
  if (!states && !variants && asked.length === 0) return 'shot needs --states, --variants or --state <name>';
  if (!variants) {
    if (values['--at'] !== undefined) return '--at needs --variants';
    if (diffProps) return '--diff-props needs --variants';
    if (onlyRounds.length > 0) return '--round needs --variants';
    if (onlyVariants.length > 0) return '--variant needs --variants';
    if (cropChanged) return '--crop changed needs --variants';
    if (values['--in'] !== undefined) return '--in needs --variants';
  }

  if (width !== null && !(Number.isInteger(width) && width > 0))
    return `--width takes a whole number of pixels, got ${values['--width']}`;
  if (preset && width !== null) return '--preset and --width cannot be combined';
  if (!(Number.isInteger(scale) && scale >= 1 && scale <= 4))
    return `--scale takes a whole number from 1 to 4, got ${values['--scale']}`;
  if (!cropChanged && cropOf(values['--crop']) === undefined)
    return `--crop takes <x,y,width,height> or changed, got ${values['--crop']}`;
  if (interaction !== null && !(INTERACTIONS as readonly string[]).includes(interaction))
    return `--interaction takes ${INTERACTIONS.join(', ')}, got ${interaction}`;
  if (!isSchemeFlag(values['--scheme'])) return `--scheme takes light or dark, got ${values['--scheme']}`;

  return null;
};

/**
 * One crop per cluster of the pixels a variant cell changes from the merged cell of its state, or of the first merged
 * state for a state the merged part does not draw, in CSS pixels inside the largest picture; empty when no variant
 * changes a pixel.
 */
export const changedCropsIn = async (options: {
  plan: Plan[][];
  sheet: SheetCell[][];
  mergedIndex: number;
  boxOf: BoxOf;
  scale: number;
}) => {
  const { plan, sheet, mergedIndex, boxOf, scale } = options;
  const pngs = sheet.flatMap((row) => row.flatMap((cell) => ('png' in cell ? [cell.png] : [])));
  const merged = new Map(
    (plan[mergedIndex] ?? []).flatMap((entry, index) => {
      const cell = sheet[mergedIndex]?.[index];

      return cell && 'png' in cell ? [[viewOf(entry.address), cell.png] as const] : [];
    }),
  );
  const firstMerged = merged.values().next().value;
  const pairs = sheet.flatMap((row, rowIndex) =>
    rowIndex === mergedIndex
      ? []
      : row.flatMap((cell, index) => {
          const entry = plan[rowIndex]?.[index];
          const before = (entry && merged.get(viewOf(entry.address))) ?? firstMerged;

          return before && 'png' in cell ? [[before, cell.png] as const] : [];
        }),
  );

  if (pngs.length === 0) return [];

  const sizes = pngs.map(pngSizeOf);
  const boxes = await Promise.all(pairs.map(([before, after]) => boxOf(before, after)));

  return changedCropsOf({
    boxes: boxes.flat(),
    frame: {
      width: Math.max(...sizes.map((size) => size.width)),
      height: Math.max(...sizes.map((size) => size.height)),
    },
    scale,
  });
};

/**
 * `et design shot <layer>/<name> --states [--variants]` draws every state of a part, and with `--variants`
 * every variant of its open sketch too, into one contact sheet PNG, and prints where it wrote it.
 */
export const designShot = async (options: {
  target: string;
  argv: string[];
  invocation: string;
  warm?: WarmDraw;
}): Promise<number> => {
  const { target, argv, invocation } = options;
  const args = argsOf(argv, {
    values: [
      '--product',
      '--at',
      '--in',
      '--round',
      '--variant',
      '--state',
      '--interaction',
      '--preset',
      '--width',
      '--scale',
      '--crop',
      '--surface',
      '--color',
      '--scheme',
      '--out',
    ],
    switches: ['--all', '--all-states', '--diff-props', '--states', '--variants'],
  });
  const usage = `usage: ${invocation} ${SHOT_USAGE}`;

  if (typeof args === 'string') {
    console.error(`${args}\n${usage}`);

    return 2;
  }

  const [requested = '', ...extra] = args.positional;
  const [sketchPart = '', sketchName] = requested.split('@');
  const inPage = args.values['--in'];
  const part = inPage ?? sketchPart;
  const asked = args.values['--state']?.split(',').filter(Boolean) ?? [];
  const states = args.flags.has('--states') || asked.length > 1;
  const variants = args.flags.has('--variants');
  const diffProps = args.flags.has('--diff-props');
  const onlyRounds = args.values['--round']?.split(',').filter(Boolean) ?? [];
  const onlyVariants = args.values['--variant']?.split(',').filter(Boolean) ?? [];
  const width = args.values['--width'] === undefined ? null : Number(args.values['--width']);
  const preset = args.values['--preset'] ?? null;
  const scale = Number(args.values['--scale'] ?? 1);
  const interaction = args.values['--interaction'] ?? null;
  const cropChanged = args.values['--crop'] === CROP_CHANGED;

  const refusal = shotRefusalOf({
    part: requested,
    extra,
    states,
    variants,
    asked,
    values: args.values,
    diffProps,
    onlyRounds,
    onlyVariants,
    width,
    preset,
    scale,
    interaction,
    cropChanged,
  });

  if (refusal) {
    console.error(`${refusal}\n${usage}`);

    return 2;
  }

  const config = configOf(target);

  if (typeof config === 'string') {
    console.error(config);

    return 1;
  }

  const resolved = shotProductOf({ target, config, asked: args.values['--product'], part: requested });

  if (typeof resolved === 'string') {
    console.error(resolved);

    return 1;
  }

  const product = resolved.name;
  const at = args.values['--at'];
  let sketchesRoot: string | undefined;

  if (at !== undefined) {
    const sketchTarget = parseTarget(requested);
    const productDir = createSystemModules({ target, config }).productOf(product)?.dir;

    if (typeof sketchTarget === 'string' || !productDir) {
      console.error(`design-explore: --at needs a <layer>/<name> part of a known product`);

      return 1;
    }

    const extracted = extractSketchAt({
      target,
      productDir,
      sketch: sketchTarget,
      commit: at,
      dest: resolve(workRootOf(target), 'at', `${product}-${at.replace(/[^\w.-]/gu, '_')}`),
    });

    if ('problem' in extracted) {
      console.error(`design-explore: ${extracted.problem}`);

      return 1;
    }

    sketchesRoot = extracted.root;
  }

  const system = createSystemModules({ target, config, sketchesRoot });
  const held = sketchHoldingOf(system.sketchesOf(product), requested);

  if (typeof held === 'string') {
    console.error(`design-explore: ${held}`);

    return 1;
  }

  const sketch = held;

  if ((variants || sketchName !== undefined) && !sketch?.variants.length) {
    console.error(`design-explore: ${requested} has no open sketch in product "${product}"`);

    return 1;
  }

  const shownVariants =
    variants && sketch
      ? shownVariantsOf({ sketch, rounds: onlyRounds, variants: onlyVariants, all: args.flags.has('--all') })
      : null;

  if (inPage !== undefined && sketch) {
    const drawn = system.productOf(product);
    const outside = drawn && inPageRefusalOf({ product: drawn, sketch, page: inPage });

    if (outside) {
      console.error(`design-explore: ${outside}`);

      return 1;
    }
  }

  if (typeof shownVariants === 'string') {
    console.error(`design-explore: ${sketchPart} has ${shownVariants}`);

    return 1;
  }

  const rows = rowsOf({
    part,
    sketchTarget: sketch?.target,
    builtState: sketch?.undesigned?.length && sketch.targets[0] === part ? sketch.target.split('@')[1] : undefined,
    variants: shownVariants,
    editOld: sketch && isEditSketch(sketch) && sketch.targets[0] === part ? EDIT_OLD : undefined,
    merged: Boolean(system.partOf({ product, part })),
    rejected: Object.fromEntries(
      (sketch?.variants ?? []).flatMap((variant) => {
        const rejection = sketch && rejectionOf(sketch, variant);

        return rejection ? [[variant, rejection]] : [];
      }),
    ),
  });

  if (!system.partOf({ product, part }) && !sketch) {
    console.error(`design-explore: product "${product}" has no part "${part}"`);

    return 1;
  }

  if (cropChanged && !system.partOf({ product, part })) {
    console.error(
      `design-explore: --crop changed compares the variants with the merged part, and ${part} is new in product "${product}"`,
    );

    return 2;
  }

  const warm = sketchesRoot === undefined ? options.warm : undefined;
  const queue = warm ? warm.queue() : createDrawQueue({ target });
  const server = warm
    ? await warm.server(config)
    : await createDesignServer({ target, config, listen: true, port: 0, sketchesRoot });

  try {
    if (!warm) await server.listen();

    const { port } = server.httpServer?.address() as AddressInfo;
    const loaded = new Map<Axis, string[]>();
    const widths = new Map<Axis, unknown>();
    const grids = new Map<Axis, ListedGrid | undefined>();
    const scrolled = new Map<Axis, string[]>();

    for (const axis of rows) {
      const found = system.partOf({ product, part, sketch: axis.sketch });

      if (!found) continue;

      const module = (await server.ssrLoadModule(
        productModuleIdOf({ file: found.file, product, sketch: axis.sketch }),
      )) as { default?: { states?: unknown; grid?: unknown; widths?: unknown; scrolls?: unknown } };
      const names = await shotStateNamesOf(module.default);

      loaded.set(axis, names);
      widths.set(axis, module.default?.widths);
      scrolled.set(axis, Array.isArray(module.default?.scrolls) ? module.default.scrolls : []);
      grids.set(axis, gridOf(module.default?.grid, names).grid);
    }

    const known = [...new Set([...loaded.values()].flat())];
    const unknown = asked.filter((name) => !known.includes(name));

    if (unknown.length > 0) {
      console.error(`design-explore: ${part} has no state ${unknown.join(', ')} (states: ${known.join(', ')})`);

      return 1;
    }

    const presets = part.startsWith('pages/') ? Object.keys(system.productOf(product)?.presets ?? {}) : null;
    const frameOf = (axis?: Axis) =>
      shotFrameOf({ asked: { preset, width, interaction }, widths: axis && widths.get(axis), presets });
    const params = drawParamsOf(args.values);

    if (args.values['--crop'] && !cropChanged) params.set('clip', args.values['--crop']);

    const shooter = createPartShooter({
      target,
      base: `http://localhost:${port}`,
      system,
      ...(warm ? { queue } : {}),
    });

    const folding = states && variants && sketch && asked.length === 0 && !args.flags.has('--all-states');
    let shown = new Map<Axis, Set<string>>();

    if (folding) {
      const resolved = system.productOf(product);
      const withdrawn = sketch.variants.filter(
        (name) => !shownVariants?.includes(name) && rejectionOf(sketch, name)?.status === 'withdrawn',
      );
      const hidden: Axis[] = withdrawn.map((name) => ({
        label: name,
        sketch: { target: sketch.target, variant: name },
      }));
      const load: SketchPartLoader = ({ file, product: name, sketch: variant }) =>
        server.ssrLoadModule(productModuleIdOf({ file, product: name, sketch: variant }));

      for (const axis of hidden) {
        const found = system.partOf({ product, part, sketch: axis.sketch });
        const module = found
          ? ((await server.ssrLoadModule(productModuleIdOf({ file: found.file, product, sketch: axis.sketch }))) as {
              default?: unknown;
            })
          : undefined;

        loaded.set(axis, module ? await shotStateNamesOf(module.default) : []);
      }

      const compared = async (axis: Axis): Promise<ComparedRow> => {
        const names = loaded.get(axis) ?? [];

        if (!axis.sketch) return { axis, names, unchanged: names };

        const { variant } = axis.sketch;
        const compare = resolved && { product: resolved, sketch, variant, load, part, pictureOf: shooter.pictureOf };
        const unchanged = compare ? await unchangedForFoldOf(compare) : [];
        const sameAsRest = compare ? await sameAsRestOf(compare) : {};

        return { axis, names, unchanged, sameAsRest };
      };

      try {
        shown = shownStatesOf({
          listed: await Promise.all(rows.map(compared)),
          hidden: await Promise.all(hidden.map(compared)),
        });
      } catch (error) {
        if (!warm) await shooter.close();

        throw error;
      }
    }

    const plan = planOf({
      base: { product, part, ...frameOf() },
      rows,
      statesOf: (axis) => {
        const names = loaded.get(axis) ?? [];
        const keep = shown.get(axis);

        return keep ? names.filter((name) => keep.has(name)) : names;
      },
      scrollsOf: (axis) => scrolled.get(axis) ?? [],
      widthOf: (axis) => frameOf(axis).width,
      states,
      state: asked[0] ?? null,
      only: states && asked.length > 0 ? asked : undefined,
    });

    try {
      const shoot = async ({ label, address, absent }: Plan, fresh = false): Promise<DrawnCell> => {
        if (absent) return { cell: { label, note: NEW_STATE_NOTE } };

        try {
          const { png, markup, note } = await shooter.pictureOf({ ...address, params, fresh });

          return {
            cell: { label, png, ...(markup === undefined ? {} : { markup }) },
            ...(note ? { notice: note } : {}),
          };
        } catch (error) {
          return { cell: { label, error: error instanceof Error ? error.message : String(error) } };
        }
      };
      const reportCell = ({ cell, notice }: DrawnCell) => {
        if (notice) console.log(`${cell.label}: ${notice}`);

        return cell;
      };
      const shootAll = async (fresh = false) => {
        const drawn = await Promise.all(
          plan.map(async (row) => {
            const cells: DrawnCell[] = [];

            for (const entry of row) {
              noteStep(`${fresh ? 'second ' : ''}shot of ${entry.label}`);
              cells.push(await shoot(entry, fresh));
            }

            return cells;
          }),
        );

        return drawn.map((row) => row.map(reportCell));
      };
      let sheet = await shootAll();
      const unstable = await unstableCellsOf({
        plan,
        first: sheet,
        second: await shootAll(true),
        boxOf: shooter.changedBoxesOf,
        pixelsOf: async (before, after) => {
          const [share = 0] = await queue.run((browser) => changedSharesOf({ browser, base: before, others: [after] }));
          const [one, other] = [pngSizeOf(before), pngSizeOf(after)];

          return Math.round(share * Math.max(one.width, other.width) * Math.max(one.height, other.height));
        },
      });
      const mergedIndex = baseRowOf(rows);
      const sheetOut = resolve(
        target,
        args.values['--out'] ??
          shotFileOf({
            target,
            product,
            part,
            sketch: inPage === undefined ? sketchName : requested.replace('/', '-'),
            variants: sketch ? onlyVariants : [],
          }),
      );
      const crops = cropChanged
        ? await changedCropsIn({ plan, sheet, mergedIndex, boxOf: shooter.changedBoxesOf, scale })
        : [];

      if (cropChanged && crops.length === 0) {
        console.log('crop changed: no variant changes a pixel of the merged part, so the full frame is drawn');
      }

      const takes =
        crops.length > 0
          ? crops.map((crop, index) => ({
              crop,
              out: crops.length === 1 ? sheetOut : sheetOut.replace(/(\.png)?$/u, `-area-${index + 1}.png`),
            }))
          : [{ crop: null, out: sheetOut }];

      mkdirSync(dirname(sheetOut), { recursive: true });

      for (const [index, { crop, out }] of takes.entries()) {
        if (crop) {
          params.set('clip', `${crop.x},${crop.y},${crop.width},${crop.height}`);
          console.log(
            `crop ${crop.x},${crop.y},${crop.width},${crop.height} (changed area ${index + 1} of ${takes.length})`,
          );
          sheet = await shootAll();
        }

        const mergedStates = new Set(plan[mergedIndex]?.flatMap((cell) => (cell.absent ? [] : [cell.address.state])));
        const props: SheetCell[][] = [];

        for (const row of diffProps ? plan : []) {
          const cells: SheetCell[] = [];

          for (const { label, address } of row) {
            cells.push(
              address.sketch && mergedStates.has(address.state)
                ? reportCell(await shoot({ label, address: { ...address, sketch: null, props: address.sketch } }))
                : { label, note: '' },
            );
          }

          props.push(cells);
        }

        if (sheet.every((row) => row.length === 0)) {
          console.error(`design-explore: ${part} has no state to draw`);

          return 1;
        }

        const shown = withDiffRows({
          rows,
          plan,
          sheet,
          props: diffProps ? props : undefined,
          grids: rows.map((axis) => (states ? grids.get(axis) : undefined)),
        });
        const { png, diffs } = await queue.run((browser) => contactSheetOf({ browser, rows: shown }));

        writeDesignFile(out, png);
        for (const line of shotReportOf({ out, diffs, sheet: shown })) console.log(line);
      }

      const live =
        at === undefined
          ? sketch
          : sketchHoldingOf(createSystemModules({ target, config }).sketchesOf(product), requested);

      if (sketch && live && typeof live !== 'string')
        for (const variant of shownVariants ?? [])
          recordShotViewed({ target, sketch: live, variant, shot: takes[0]?.out ?? sheetOut, drawn: sketch });

      for (const line of unstableReportOf(unstable)) console.error(line);

      const hosts =
        sketch && variants && inPage === undefined && args.values['--out'] === undefined && at === undefined
          ? hostPagesOf({ product: system.productOf(product) as ResolvedProduct, sketch })
          : [];
      let hostCode = 0;

      for (const host of hosts) {
        console.log(`host page ${host}: ${requested} drawn in it`);
        hostCode = Math.max(hostCode, await designShot({ ...options, argv: [...argv, '--in', host] }));
      }

      return unstable.length > 0 ? 1 : hostCode;
    } finally {
      if (!warm) await shooter.close();
    }
  } catch (error) {
    if (error instanceof ThumbUnavailableError) {
      console.error(error.message);

      return 1;
    }

    throw error;
  } finally {
    if (!warm) {
      await queue.close();
      await server.close();
    }
  }
};
