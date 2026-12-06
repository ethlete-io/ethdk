import { existsSync, readFileSync } from 'fs';
import { isAbsolute, relative, resolve } from 'path';
import { ASSETS_FOLDER } from '../assets';
import { decodePng, Pixels } from '../part-compare';
import { rejectionOf, runningRoundOf, Sketch, SketchReference } from './sketch';

const REFERENCE_PAIR = /^([a-z0-9][a-z0-9-]*)=(.+)$/u;

/** How far apart, as a ratio, the width-to-height of a kept look and its reference may be before check warns. */
export const REFERENCE_SHAPE_RATIO = 1.25;

const BACKGROUND_STEP = 10;
const OBJECT_GAP = 8;

/**
 * The `<state>=<image>` pair of `sketch reference`, the image a path under the product's `assets/` folder, or why it
 * is none.
 */
export const referencePairOf = (options: {
  pair: string;
  productDir: string;
}): { state: string; image: string } | string => {
  const match = REFERENCE_PAIR.exec(options.pair.trim());

  if (!match)
    return `sketch reference needs <state>=<image>, e.g. film=assets/reference/title-card.png; got "${options.pair}"`;

  const [, state = '', given = ''] = match;
  const image = relative(options.productDir, resolve(options.productDir, given)).split('\\').join('/');

  if (image.startsWith('..') || isAbsolute(image) || !image.startsWith(`${ASSETS_FOLDER}/`))
    return `${given} is not under the product's ${ASSETS_FOLDER}/ folder - copy the reference picture there first`;
  if (!image.endsWith('.png')) return `${given} is no .png - save the reference picture as a PNG screenshot`;
  if (!existsSync(resolve(options.productDir, image))) return `${given} does not exist in the product`;

  return { state, image };
};

/** `reference` with `change` applied, recorded by `by`. */
export const withReference = (options: {
  reference: SketchReference | undefined;
  change: { image?: { state: string; image: string }; keeps?: string; departs?: { round: string; why: string } };
  by: string;
}): SketchReference => {
  const { reference, change, by } = options;
  const images = { ...reference?.images, ...(change.image ? { [change.image.state]: change.image.image } : {}) };
  const keeps = [...new Set([...(reference?.keeps ?? []), ...(change.keeps ? [change.keeps] : [])])];
  const departs = { ...reference?.departs, ...(change.departs ? { [change.departs.round]: change.departs.why } : {}) };

  return {
    images,
    ...(keeps.length > 0 ? { keeps } : {}),
    ...(Object.keys(departs).length > 0 ? { departs } : {}),
    by,
  };
};

const imagesText = (reference: SketchReference) =>
  Object.entries(reference.images)
    .map(([state, image]) => `${state}: ${image}`)
    .join(', ');

/**
 * The `REFERENCE-*` refusals of a sketch that records a reference look: no live variant keeps it while the running
 * round does not say why it departs, a keeping variant without a state of a referenced case, or a reference picture
 * the product lacks.
 */
export const referenceLinesOf = (options: { sketch: Sketch; productDir: string }): string[] => {
  const { sketch, productDir } = options;
  const reference = sketch.reference;

  if (!reference || Object.keys(reference.images).length === 0) return [];

  const lost = Object.values(reference.images)
    .filter((image) => !existsSync(resolve(productDir, image)))
    .map((image) => `REFERENCE-MISSING ${sketch.target}: the reference picture ${image} is not in the product`);
  const round = runningRoundOf(sketch).key;
  const keeping = (reference.keeps ?? []).filter(
    (variant) => sketch.variants.includes(variant) && !rejectionOf(sketch, variant),
  );
  const unkept =
    keeping.length > 0 || reference.departs?.[round]
      ? []
      : [
          `REFERENCE-UNKEPT ${sketch.target} has the reference look ${imagesText(reference)}, but no live variant ` +
            `keeps it - draw one variant with that look as it is (its picture, shape and text) and mark it with ` +
            `\`sketch reference ${sketch.target} --keeps <variant>\`, or, when the user asked to leave that look, ` +
            `say so with \`sketch reference ${sketch.target} --departs "<what the user asked>"\``,
        ];

  return [...lost, ...unkept];
};

const differs = (pixels: Pixels, { at, ground }: { at: number; ground: readonly number[] }) =>
  [0, 1, 2].some((channel) => Math.abs((pixels.data[at + channel] ?? 0) - (ground[channel] ?? 0)) > BACKGROUND_STEP);

/**
 * The width-to-height ratio of the first object in a picture, read from the left: the columns that differ from the
 * picture's top-left colour up to the first gap of background, and the rows those columns draw in. `null` when the
 * picture draws nothing.
 */
export const firstObjectShapeOf = (pixels: Pixels): number | null => {
  const ground = [0, 1, 2].map((channel) => pixels.data[channel] ?? 0);
  const inkColumn = (x: number) => {
    for (let y = 0; y < pixels.height; y++)
      if (differs(pixels, { at: (y * pixels.width + x) * 4, ground })) return true;

    return false;
  };
  let left = -1;
  let right = -1;

  for (let x = 0, gap = 0; x < pixels.width; x++) {
    if (inkColumn(x)) {
      if (left < 0) left = x;
      right = x;
      gap = 0;
    } else if (left >= 0 && ++gap >= OBJECT_GAP) break;
  }

  if (left < 0) return null;

  let top = -1;
  let bottom = -1;

  for (let y = 0; y < pixels.height; y++)
    for (let x = left; x <= right; x++)
      if (differs(pixels, { at: (y * pixels.width + x) * 4, ground })) {
        if (top < 0) top = y;
        bottom = y;
        break;
      }

  return (right - left + 1) / (bottom - top + 1);
};

/**
 * One `REFERENCE-SHAPE` warning per state of a keeping variant whose first object differs in shape from the first
 * object of its reference picture by more than `REFERENCE_SHAPE_RATIO`: a portrait card drawn as a wide tile.
 */
export const referenceShapeWarningsOf = (options: {
  sketch: Sketch;
  productDir: string;
  part: string;
  variants: readonly { name: string; states: ReadonlyMap<string, { shot: Buffer }> }[];
}): string[] => {
  const reference = options.sketch.reference;

  if (!reference) return [];

  return options.variants
    .filter((variant) => reference.keeps?.includes(variant.name))
    .flatMap((variant) =>
      Object.entries(reference.images).flatMap(([state, image]) => {
        const shot = variant.states.get(state)?.shot;
        const path = resolve(options.productDir, image);

        if (!shot)
          return [
            `REFERENCE-SHAPE ${options.part} variant ${variant.name} keeps the reference look but draws no state ${state} to compare with ${image}`,
          ];
        if (!existsSync(path)) return [];

        const drawn = firstObjectShapeOf(decodePng(shot));
        const wanted = firstObjectShapeOf(decodePng(readFileSync(path)));

        if (drawn === null || wanted === null) return [];

        const ratio = Math.max(drawn, wanted) / Math.min(drawn, wanted);

        return ratio <= REFERENCE_SHAPE_RATIO
          ? []
          : [
              `REFERENCE-SHAPE ${options.part} variant ${variant.name} keeps the reference look, but its ${state} ` +
                `draws its first object ${drawn.toFixed(2)}:1 wide to high where ${image} shows ${wanted.toFixed(2)}:1 - ` +
                `draw the look as the reference shows it`,
            ];
      }),
    );
};
