import { DesignConfig } from './design-config';
import { couldNotRenderText } from './failure-line';
import { PictureOf } from './merge-compare';
import { decodePng } from './system/part-compare';
import { partKeyOf, ResolvedProduct } from './system/resolve-product';
import { overlaySketch } from './system/sketch/overlay';
import { ReadyFinding, ReadyFindingLines, readyFindingLinesOf } from './system/sketch/ready-findings';
import { rejectionOf, Sketch } from './system/sketch/sketch';
import { framesOf, SketchPartLoader } from './system/sketch/unchanged-states';
import { productModuleIdOf } from './system/system-modules';
import { shooterOf } from './ready-shots';
import { drawingOn, WarmDraw } from './warm-draw';

/**
 * A channel may differ by this much of 255 and two states still render the same picture: colour rounding, not a
 * difference their CSS draws, so a faint tint such as an 8% hover counts as its own picture.
 */
export const SAME_PICTURE_TOLERANCE = 2;

type Pixels = ReturnType<typeof decodePng>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const pixelsOf = (png: Buffer): Pixels | null => {
  try {
    return decodePng(png);
  } catch {
    return null;
  }
};

const samePicture = (one: Pixels | null | undefined, two: Pixels | null | undefined) => {
  if (!one || !two || one.width !== two.width || one.height !== two.height) return false;

  for (let at = 0; at < one.data.length; at++)
    if (Math.abs((one.data[at] as number) - (two.data[at] as number)) > SAME_PICTURE_TOLERANCE) return false;

  return true;
};

const gridRowsOf = (definition: Record<string, unknown>) => {
  const grid = definition['grid'];
  const rows = isRecord(grid) && isRecord(grid['rows']) ? Object.values(grid['rows']).filter(isRecord) : [];

  return rows.flatMap((cells) =>
    typeof cells['rest'] === 'string' ? [{ rest: cells['rest'], row: new Set(Object.values(cells)) }] : [],
  );
};

const requiredByGridOf = (definition: Record<string, unknown>) => {
  const rows = gridRowsOf(definition);

  return (one: string, other: string) =>
    rows.some(({ rest, row }) => (rest === one && !row.has(other)) || (rest === other && !row.has(one)));
};

/**
 * One line per pair of states of a target of a live variant that render the same picture in every frame, by the
 * `SAME_PICTURE_TOLERANCE`, whether or not one is the other's rest state. A state that fails to draw counts as
 * different. The rest cell of a grid row is not paired with a state outside its row: the grid needs that cell as the
 * rest its interactions are drawn against, even where it draws like another state.
 */
export const sameStateFindingsOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
  pictureOf: PictureOf;
}): Promise<ReadyFinding[]> => {
  const { product, sketch, load, pictureOf } = options;
  const findings: ReadyFinding[] = [];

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
      const requiredByGrid = requiredByGridOf(loaded);
      const frames = framesOf(loaded, drawnPart.layer === 'pages' ? Object.keys(product.presets) : null);
      let pairs = names.flatMap((one, index) =>
        names
          .slice(index + 1)
          .filter((other) => !requiredByGrid(one, other))
          .map((other) => [one, other] as const),
      );

      for (const frame of frames) {
        if (pairs.length === 0) break;

        const states = new Set(pairs.flat());
        const pictures = new Map(
          await Promise.all(
            [...states].map(async (state) => {
              const pixels = await pictureOf({
                product: product.name,
                part: target,
                state,
                ...frame,
                sketch: on,
                params: new URLSearchParams(),
                priority: 'low',
              })
                .then((picture) => pixelsOf(picture.png))
                .catch(() => null);

              return [state, pixels] as const;
            }),
          ),
        );

        pairs = pairs.filter(([one, other]) => samePicture(pictures.get(one), pictures.get(other)));
      }

      for (const [one, other] of pairs)
        findings.push({
          line:
            `${sketch.target} ${variant}: ${target} ${one} draws the same as ${other} ` +
            'in every frame - give one a change the user sees, or drop it',
          scope: { part: target, variants: [variant], states: [one, other] },
        });
    }

  return findings;
};

/** Shoots every state of each target of each live variant on a render server; see `sameStateFindingsOf`. */
export const sameStateLines = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  warm?: WarmDraw;
}): Promise<ReadyFindingLines> => {
  try {
    return await drawingOn(options, async (drawing) => {
      const loaded = {
        ...options,
        load: (({ file, product, sketch }) =>
          drawing.server.ssrLoadModule(productModuleIdOf({ file, product, sketch }))) satisfies SketchPartLoader,
        pictureOf: shooterOf(options, drawing).pictureOf,
      };

      return readyFindingLinesOf({ ...loaded, findings: await sameStateFindingsOf(loaded) });
    });
  } catch (error) {
    return {
      refusals: [couldNotRenderText(options.sketch.target, error instanceof Error ? error.message : String(error))],
      warnings: [],
    };
  }
};
