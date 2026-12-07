import { ReadyFinding } from './ready-findings';
import { existsSync, readFileSync } from 'fs';
import { isAbsolute, relative, resolve } from 'path';
import { ASSETS_FOLDER } from '../assets';
import { decodePng, Pixels } from '../part-compare';
import { openRoundSketchOf, rejectionOf, runningRoundOf, Sketch, SketchReference } from './sketch';

const REFERENCE_PAIR = /^([a-z0-9][a-z0-9-]*)=(.+)$/u;

/** How far apart, as a ratio, the width-to-height of a kept look and its reference may be before check warns. */
export const REFERENCE_SHAPE_RATIO = 1.25;

const BACKGROUND_STEP = 10;
const OBJECT_GAP = 8;
const ELEMENT_GAP_SHARE = 0.5;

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
 * The `REFERENCE-*` refusals of a sketch that records a reference look: no live variant of the running round keeps it
 * while that round does not say why it departs, a keeping variant without a state of a referenced case, or a reference picture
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
  const running = openRoundSketchOf(sketch).variants;
  const keeping = (reference.keeps ?? []).filter(
    (variant) => running.includes(variant) && !rejectionOf(sketch, variant),
  );
  const unkept =
    keeping.length > 0 || reference.departs?.[round]
      ? []
      : [
          `REFERENCE-UNKEPT ${sketch.target} has the reference look ${imagesText(reference)}, but no live variant of the running round ` +
            `keeps it - draw one variant with that look as it is (its picture, shape and text) and mark it with ` +
            `\`sketch reference ${sketch.target} --keeps <variant>\`, or, when the user asked to leave that look, ` +
            `say so with \`sketch reference ${sketch.target} --departs "<what the user asked>"\``,
        ];

  return [...lost, ...unkept];
};

const differs = (pixels: Pixels, { at, ground }: { at: number; ground: readonly number[] }) =>
  [0, 1, 2].some((channel) => Math.abs((pixels.data[at + channel] ?? 0) - (ground[channel] ?? 0)) > BACKGROUND_STEP);

type Box = { left: number; right: number; top: number; bottom: number };

const firstObjectBoxOf = (pixels: Pixels): Box | null => {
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

  return { left, right, top, bottom };
};

/**
 * The width-to-height ratio of the first object in a picture, read from the left: the columns that differ from the
 * picture's top-left colour up to the first gap of background, and the rows those columns draw in. `null` when the
 * picture draws nothing.
 */
export const firstObjectShapeOf = (pixels: Pixels): number | null => {
  const box = firstObjectBoxOf(pixels);

  return box ? (box.right - box.left + 1) / (box.bottom - box.top + 1) : null;
};

const dominantColourOf = (pixels: Pixels, box: Box) => {
  const buckets = new Map<number, { count: number; sum: [number, number, number] }>();

  for (let y = box.top; y <= box.bottom; y++)
    for (let x = box.left; x <= box.right; x++) {
      const at = (y * pixels.width + x) * 4;
      const [r = 0, g = 0, b = 0] = pixels.data.subarray(at, at + 3);
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      const bucket = buckets.get(key) ?? { count: 0, sum: [0, 0, 0] };

      bucket.count++;
      bucket.sum[0] += r;
      bucket.sum[1] += g;
      bucket.sum[2] += b;
      buckets.set(key, bucket);
    }

  const top = [...buckets.values()].reduce((best, bucket) => (bucket.count > best.count ? bucket : best));

  return top.sum.map((sum) => sum / top.count);
};

/**
 * The elements the first object of a picture draws, left to right, each as its span in shares of the object's width:
 * the marks that differ from the object's most common colour and do not touch its edge (a frame or fill), grouped
 * while less than half the object's height apart. A capsule with a menu icon, a search field and a filter reads as
 * three.
 */
export const elementSpansOf = (pixels: Pixels): { from: number; to: number }[] => {
  const box = firstObjectBoxOf(pixels);

  if (!box) return [];

  const ground = dominantColourOf(pixels, box);
  const width = box.right - box.left + 1;
  const height = box.bottom - box.top + 1;
  const ink = new Uint8Array(width * height);

  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      ink[y * width + x] = differs(pixels, { at: ((box.top + y) * pixels.width + box.left + x) * 4, ground }) ? 1 : 0;

  const marked = new Uint8Array(width);
  const seen = new Uint8Array(width * height);

  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || seen[start]) continue;

    const mark: number[] = [];
    const queue = [start];
    let edge = false;

    seen[start] = 1;

    while (queue.length > 0) {
      const at = queue.pop() ?? 0;
      const x = at % width;
      const y = (at - x) / width;

      mark.push(x);
      edge ||= x === 0 || y === 0 || x === width - 1 || y === height - 1;

      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          const next = ny * width + nx;

          if (nx < 0 || ny < 0 || nx >= width || ny >= height || !ink[next] || seen[next]) continue;

          seen[next] = 1;
          queue.push(next);
        }
    }

    if (!edge) mark.forEach((x) => (marked[x] = 1));
  }

  const gap = height * ELEMENT_GAP_SHARE;
  const spans: { from: number; to: number }[] = [];
  let from = -1;
  let to = -1;

  for (let x = 0; x < width; x++) {
    if (!marked[x]) continue;
    if (from >= 0 && x - to > gap) {
      spans.push({ from: from / width, to: to / width });
      from = -1;
    }
    if (from < 0) from = x;
    to = x;
  }

  if (from >= 0) spans.push({ from: from / width, to: to / width });

  return spans;
};

const startsText = (spans: { from: number }[]) => spans.map((span) => `${Math.round(span.from * 100)}%`).join(', ');

/**
 * One `REFERENCE-DROPPED` refusal per state of a keeping variant of the running round whose first object draws fewer
 * elements than the first object of its reference picture, see `elementSpansOf`: a capsule without the menu icon the
 * reference shows.
 */
export const referenceElementFindingsOf = (options: {
  sketch: Sketch;
  productDir: string;
  part: string;
  variants: readonly { name: string; states: ReadonlyMap<string, { shot: Buffer }> }[];
}): ReadyFinding[] => {
  const reference = options.sketch.reference;

  if (!reference) return [];

  const running = openRoundSketchOf(options.sketch).variants;

  return options.variants
    .filter((variant) => reference.keeps?.includes(variant.name) && running.includes(variant.name))
    .flatMap((variant) =>
      Object.entries(reference.images).flatMap(([state, image]) => {
        const shot = variant.states.get(state)?.shot;
        const path = resolve(options.productDir, image);

        if (!shot || !existsSync(path)) return [];

        const drawn = elementSpansOf(decodePng(shot));
        const wanted = elementSpansOf(decodePng(readFileSync(path)));

        return drawn.length >= wanted.length
          ? []
          : [
              {
                line:
                  `REFERENCE-DROPPED ${options.part} variant ${variant.name} keeps the reference look, but its ${state} ` +
                  `draws ${drawn.length} separate elements across its first object where ${image} shows ` +
                  `${wanted.length} (reference starts at ${startsText(wanted)} of its width, drawn at ` +
                  `${startsText(drawn)}) - draw every element the reference shows, or, when the user asked to leave ` +
                  `that look, draw it as a new variant in a new round that does not keep the reference and say so ` +
                  `with \`sketch reference ${options.part} --departs "<what the user asked>"\``,
                scope: { part: options.part, variants: [variant.name], states: [state] },
              },
            ];
      }),
    );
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
