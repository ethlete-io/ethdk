import { writeFileSync } from 'fs';
import { resolve } from 'path';
import { DesignConfig } from './design-config';
import { shooterOf } from './ready-shots';
import { readPartModule } from './system/list-system';
import { onGroundOf } from './system/part-compare';
import { partKeyOf, ResolvedProduct } from './system/resolve-product';
import { ReviewShot, ReviewShotAsk } from './system/sketch/fresh-review';
import { overlaySketch } from './system/sketch/overlay';
import { runningRoundOf, Sketch } from './system/sketch/sketch';
import { defaultFrameOf } from './system/sketch/unchanged-states';
import { productModuleIdOf } from './system/system-modules';
import { drawingOn, WarmDraw } from './warm-draw';

type ShotOptions = {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  warm?: WarmDraw;
  dir: string;
  asks: ReviewShotAsk[];
};

const fileNameOf = (index: number, name: string) =>
  `${String(index + 1).padStart(2, '0')}-${name.replace(/[^a-z0-9]+/giu, '-').toLowerCase()}.png`;

const statesOf = (ask: ReviewShotAsk, drawn: string[]) => {
  const asked = ask.sketch ? (runningRoundOf(ask.sketch.of).asks ?? []).filter((state) => drawn.includes(state)) : [];

  return [...new Set([...asked, ...drawn])].slice(0, ask.states);
};

/**
 * Shoots each asked part at its default frame into `dir`, the first states of each, the states its round asks first.
 * A variant shot that fails refuses the review with its reason; a context shot that fails is left out.
 */
export const reviewShotsOf = (options: ShotOptions): Promise<ReviewShot[] | string> =>
  drawingOn(options, async (drawing) => {
    const shooter = shooterOf(options, drawing);
    const shots: ReviewShot[] = [];

    for (const [index, ask] of options.asks.entries()) {
      const variant = ask.sketch ? { target: ask.sketch.of.target, variant: ask.sketch.variant } : null;
      const product = ask.sketch
        ? overlaySketch({ product: options.product, sketch: ask.sketch.of, variant: ask.sketch.variant })
        : options.product;
      const part = product.parts.find((entry) => partKeyOf(entry) === ask.part);

      try {
        if (!part) throw new Error(`${ask.part} is not drawn`);

        const read = await readPartModule({
          part: { file: part.file },
          product: options.product.name,
          load: () =>
            drawing.server.ssrLoadModule(
              productModuleIdOf({ file: part.file, product: options.product.name, sketch: variant }),
            ),
        });

        if (read.problem) throw new Error(read.problem);

        const frame = defaultFrameOf(
          { widths: 'widths' in read ? read.widths : undefined, interactions: read.interactions },
          part.layer === 'pages' ? Object.keys(options.product.presets) : null,
        );

        for (const state of statesOf(ask, read.states)) {
          const picture = await shooter.pictureOf({
            product: options.product.name,
            part: ask.part,
            state,
            ...frame,
            sketch: variant,
            params: new URLSearchParams(),
          });
          const file = fileNameOf(index, `${ask.label}-${state}`);

          writeFileSync(resolve(options.dir, file), onGroundOf(picture.png, picture.ground));
          shots.push({ file, label: `${ask.label}, state ${state}` });
        }
      } catch (error) {
        if (ask.required)
          return `could not shoot ${ask.label}: ${error instanceof Error ? error.message : String(error)}`;
      }
    }

    return shots;
  });
