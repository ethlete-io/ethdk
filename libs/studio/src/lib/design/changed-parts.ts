import { relative, resolve, sep } from 'path';
import { DesignConfig } from './design-config';
import { partUsersOf, SHARED_FOLDER } from './system/imports';
import { isLayer } from './system/layers';
import { partKeyOf } from './system/resolve-product';
import {
  fileOfModuleId,
  isSketched,
  productOfModuleId,
  sketchOfModuleId,
  SketchVariant,
  SystemModules,
} from './system/system-modules';

/** One part as a frame draws it: in a product, or in one variant of one of the product's sketches. */
export type DrawnPart = { product: string; part: string; sketch: SketchVariant | null };

/**
 * The parts a file change redraws, or every part when the server cannot tell. `errored` asks a frame
 * that shows an error to reload too: a new file may be the one it missed.
 */
export type PartsChange = { all: true } | { all: false; parts: DrawnPart[]; errored?: true };

export const ALL_PARTS: PartsChange = { all: true };

const drawnKeyOf = (drawn: DrawnPart) =>
  JSON.stringify([drawn.product, drawn.part, drawn.sketch?.target ?? null, drawn.sketch?.variant ?? null]);

/** Whether `change` redraws `drawn`. */
export const redraws = (change: PartsChange, drawn: DrawnPart) =>
  change.all || change.parts.some((part) => drawnKeyOf(part) === drawnKeyOf(drawn));

const drawnSystemsOf = (system: SystemModules, product: string): (SketchVariant | null)[] => [
  null,
  ...system.sketchesOf(product).flatMap(({ target, variants }) => variants.map((variant) => ({ target, variant }))),
];

const partsDrawnIn = (options: { system: SystemModules; product: string; sketch: SketchVariant | null }) =>
  (options.system.drawnOf(options.product, options.sketch)?.parts ?? []).map((part): DrawnPart => ({
    product: options.product,
    part: partKeyOf(part),
    sketch: options.sketch,
  }));

const everyPartOf = (system: SystemModules, product: string): DrawnPart[] =>
  drawnSystemsOf(system, product).flatMap((sketch) => partsDrawnIn({ system, product, sketch }));

/** Every part a frame draws under `file` as one of its tokens stylesheets, in any product or sketch variant. */
const partsUnderTokens = (options: { system: SystemModules; products: string[]; file: string }): DrawnPart[] => {
  const { system, products, file } = options;

  return products.flatMap((product) =>
    drawnSystemsOf(system, product).flatMap((sketch) => {
      const drawsUnder = system.tokenStylesheetsOf({ product, sketch }).some((css) => resolve(css) === resolve(file));

      return drawsUnder ? partsDrawnIn({ system, product, sketch }) : [];
    }),
  );
};

const partOfModuleId = (system: SystemModules, id: string): DrawnPart | null => {
  const product = productOfModuleId(id);

  if (!product) return null;

  const sketch = sketchOfModuleId(id);
  const file = fileOfModuleId(id);
  const part = system.drawnOf(product, sketch)?.parts.find((candidate) => candidate.file === file);

  return part ? { product, part: partKeyOf(part), sketch } : null;
};

/** The part of each product whose source `file` is, and every part that embeds it, directly or not. */
const partsEmbedding = (options: { system: SystemModules; products: string[]; file: string }): DrawnPart[] =>
  options.products.flatMap((product) => {
    const resolved = options.system.productOf(product);
    const own = resolved?.parts.find((part) => resolve(part.file) === resolve(options.file));

    if (!resolved || !own) return [];

    const users = partUsersOf(resolved);
    const reached = new Set([partKeyOf(own)]);

    for (const key of reached) for (const user of users.get(key) ?? []) reached.add(user);

    return [...reached].map((part): DrawnPart => ({ product, part, sketch: null }));
  });

/**
 * The parts a change to `file` redraws: every part of a product whose `styles` the file is or feeds, the part whose
 * source the file is and every part that embeds it,
 * every part drawn under the file as a tokens stylesheet,
 * and every part among the modules that import the file, directly or not (`dependents`, which holds
 * the file's own modules too).
 */
export const changedPartsOf = (options: {
  target: string;
  config: DesignConfig;
  system: SystemModules;
  file: string;
  dependents: string[];
}): PartsChange => {
  const { target, config, system, file, dependents } = options;
  const files = new Set([resolve(file), ...dependents.map((id) => resolve(fileOfModuleId(id)))]);
  const styled = Object.entries(config.products ?? {}).flatMap(([product, entry]) =>
    (entry.styles ?? []).some((style) => files.has(resolve(target, style))) ? [product] : [],
  );
  const parts = new Map<string, DrawnPart>();

  for (const drawn of [
    ...styled.flatMap((product) => everyPartOf(system, product)),
    ...partsUnderTokens({ system, products: Object.keys(config.products ?? {}), file }),
    ...partsEmbedding({ system, products: Object.keys(config.products ?? {}), file }),
    ...dependents.flatMap((id) => partOfModuleId(system, id) ?? []),
  ]) {
    parts.set(drawnKeyOf(drawn), drawn);
  }

  return { all: false, parts: [...parts.values()] };
};

/**
 * The parts drawn in every sketch variant of `product` that borrows a part from the open sketch in `dir`, or
 * `null` when that sketch has no target the product lacks, so it lends nothing.
 */
export const borrowingPartsOf = (options: { system: SystemModules; product: string; dir: string }) => {
  const { system, product, dir } = options;
  const lender = system.sketchesOf(product).find((sketch) => resolve(sketch.dir) === resolve(dir));
  const held = new Set(system.productOf(product)?.parts.map(partKeyOf) ?? []);

  if (!lender || lender.targets.every((key) => held.has(key))) return null;

  return drawnSystemsOf(system, product).flatMap((sketch) => {
    const drawn = sketch ? system.drawnOf(product, sketch) : null;
    const borrows = !!drawn && isSketched(drawn) && drawn.borrowed.some((entry) => entry.sketch === lender.target);

    return borrows ? partsDrawnIn({ system, product, sketch }) : [];
  });
};

const partFolderOf = (segments: string[]) => {
  const [layer, name, inside] = segments;

  return layer && name && inside !== undefined && isLayer(layer) ? `${layer}/${name}` : null;
};

/**
 * The frames a file that came or went redraws: every part of the product whose part folder or `shared/`
 * holds it, since an `@system/...` or `@shared/...` import anywhere in the product may now resolve to
 * another file, or the parts of the variant whose folder holds it. A file in no part folder redraws no
 * part, only the frames that show an error.
 */
export const addedPartsOf = (options: {
  designRoot: string;
  baseDirs: string[];
  system: SystemModules;
  file: string;
}) => {
  const { designRoot, baseDirs, system, file } = options;
  const none: PartsChange = { all: false, parts: [], errored: true };
  const inDesign = relative(designRoot, file).split(sep);
  const [product, ...rest] = inDesign;

  if (product && !inDesign[0]?.startsWith('..') && system.productOf(product)) {
    if (rest[0] === 'sketches') {
      const [folder, variant, ...inside] = rest.slice(1);
      const layer = folder?.split('-')[0];

      if (!folder || !variant || inside.length === 0 || !layer || !isLayer(layer)) return none;

      const target = `${layer}/${folder.slice(layer.length + 1)}`;
      const parts = everyPartOf(system, product).filter(
        (drawn) => drawn.sketch?.target === target && drawn.sketch.variant === variant,
      );

      return parts.length > 0 ? ({ all: false, parts } satisfies PartsChange) : none;
    }

    return partFolderOf(rest) || rest[0] === SHARED_FOLDER
      ? ({ all: false, parts: everyPartOf(system, product) } satisfies PartsChange)
      : none;
  }

  const baseDir = baseDirs.find((dir) => file.startsWith(`${dir}${sep}`));

  const inBase = baseDir ? relative(baseDir, file).split(sep) : [];

  if (!baseDir || (!partFolderOf(inBase) && inBase[0] !== SHARED_FOLDER)) return none;

  return {
    all: false,
    parts: system.products().flatMap((name) => everyPartOf(system, name)),
  } satisfies PartsChange;
};
