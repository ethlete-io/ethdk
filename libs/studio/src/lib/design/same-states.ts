import { DesignConfig } from './design-config';
import { couldNotRenderText } from './failure-line';
import { PictureOf } from './merge-compare';
import { createPartShooter } from './shot';
import { decodePng } from './system/part-compare';
import { partKeyOf, ResolvedProduct } from './system/resolve-product';
import { overlaySketch } from './system/sketch/overlay';
import { rejectionOf, Sketch } from './system/sketch/sketch';
import { framesOf, SketchPartLoader } from './system/sketch/unchanged-states';
import { createSystemModules, productModuleIdOf } from './system/system-modules';
import { drawingOn, WarmDraw } from './warm-draw';

/** A channel may differ by this much of 255 and two states still render the same picture; the tolerance of the client-run judge. */
export const SAME_PICTURE_TOLERANCE = 12;

type Pixels = ReturnType<typeof decodePng>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const pixelsOf = (png: Buffer): Pixels | null => {
  try {
    return decodePng(png);
  } catch {
    return null;
  }
};

const samePicture = (one: Pixels | null, two: Pixels | null) => {
  if (!one || !two || one.width !== two.width || one.height !== two.height) return false;

  for (let at = 0; at < one.data.length; at++)
    if (Math.abs((one.data[at] as number) - (two.data[at] as number)) > SAME_PICTURE_TOLERANCE) return false;

  return true;
};

/**
 * One line per pair of states of a target of a live variant that render the same picture in every frame, by the
 * tolerance of the client-run judge, whether or not one is the other's rest state. A state that fails to draw counts
 * as different.
 */
export const sameStateLinesOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
  pictureOf: PictureOf;
}): Promise<string[]> => {
  const { product, sketch, load, pictureOf } = options;
  const lines: string[] = [];

  for (const variant of sketch.variants.filter((entry) => !rejectionOf(sketch, entry)))
    for (const target of sketch.targets) {
      const drawnPart = overlaySketch({ product, sketch, variant }).parts.find((part) => partKeyOf(part) === target);

      if (!drawnPart) continue;

      const on = { target: sketch.target, variant };
      const loaded = (
        (await load({ file: drawnPart.file, product: product.name, sketch: on }).catch(() => null)) as {
          default?: unknown;
        } | null
      )?.default;

      if (!isRecord(loaded) || !isRecord(loaded['states'])) continue;

      const names = Object.keys(loaded['states']);
      const frames = framesOf(loaded, drawnPart.layer === 'pages' ? Object.keys(product.presets) : null);
      const pictures = await Promise.all(
        names.map((state) =>
          Promise.all(
            frames.map((frame) =>
              pictureOf({
                product: product.name,
                part: target,
                state,
                ...frame,
                sketch: on,
                params: new URLSearchParams(),
                priority: 'low',
              }).then((picture) => pixelsOf(picture.png)),
            ),
          ).catch(() => null),
        ),
      );

      names.forEach((one, index) => {
        const shots = pictures[index];

        for (let other = index + 1; other < names.length; other++) {
          const seen = pictures[other];

          if (shots && seen && shots.every((pixels, frame) => samePicture(pixels, seen[frame] ?? null)))
            lines.push(
              `${sketch.target} ${variant}: ${target} ${one} draws the same as ${names[other]} in every frame - ` +
                `give one a change the user sees, or drop it`,
            );
        }
      });
    }

  return lines;
};

/** Shoots every state of each target of each live variant on a render server; see `sameStateLinesOf`. */
export const sameStateLines = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  warm?: WarmDraw;
}): Promise<string[]> => {
  try {
    return await drawingOn(options, ({ server, base, queue }) =>
      sameStateLinesOf({
        product: options.product,
        sketch: options.sketch,
        load: ({ file, product, sketch }) => server.ssrLoadModule(productModuleIdOf({ file, product, sketch })),
        pictureOf: createPartShooter({
          target: options.target,
          base,
          system: createSystemModules({ target: options.target, config: options.config }),
          queue,
        }).pictureOf,
      }),
    );
  } catch (error) {
    return [couldNotRenderText(options.sketch.target, error instanceof Error ? error.message : String(error))];
  }
};
