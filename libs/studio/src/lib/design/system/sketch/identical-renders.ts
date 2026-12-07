import { createHash } from 'crypto';
import { PictureOf } from '../../merge-compare';
import { DRAWS_AT_ONCE } from '../../thumb';
import { onGroundOf } from '../part-compare';
import { BoxOf } from '../../variant-diff';
import { inOrderAtOnce } from '../in-order-at-once';
import { EDIT_NEW } from './edit-old-base';
import { alikePairFindingsOf, lookAlikeWarningsOf } from './look-alike';
import { referenceElementFindingsOf, referenceShapeWarningsOf } from './reference-look';
import { readPartModule } from '../list-system';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { SketchVariant } from '../system-modules';
import { isEditSketch } from './merged-parts';
import { overlaySketch } from './overlay';
import { ReadyFinding } from './ready-findings';
import { rejectionOf, Sketch } from './sketch';
import { framesOf, SketchPartLoader } from './unchanged-states';

type DrawnState = { hash: string; shot: Buffer };

type Drawing = { states: Map<string, DrawnState>; failed: Set<string> };

type Drawn = { name: string } & Drawing;

const AKTUELL = 'Aktuell';

const drawingOf = async (options: {
  product: ResolvedProduct;
  part: string;
  file: string;
  sketch: SketchVariant | null;
  load: SketchPartLoader;
  pictureOf: PictureOf;
  loadOnly?: boolean;
}): Promise<Drawing | { problem: string } | null> => {
  const { product, part, file, sketch, load, pictureOf } = options;
  const read = await readPartModule({
    part: { file },
    product: product.name,
    load: () => load({ file, product: product.name, sketch }),
  });

  if (read.problem) return { problem: read.problem };
  if (options.loadOnly) return null;

  const layer = product.parts.find((entry) => partKeyOf(entry) === part)?.layer ?? part.split('/')[0];
  const frames = framesOf(
    { widths: 'widths' in read ? read.widths : undefined, interactions: read.interactions },
    layer === 'pages' ? Object.keys(product.presets) : null,
  );
  const drawn = await inOrderAtOnce({
    items: read.states,
    limit: DRAWS_AT_ONCE,
    run: async (state): Promise<[string, DrawnState] | string> => {
      try {
        const pictures = await Promise.all(
          frames.map((frame) =>
            pictureOf({ product: product.name, part, state, ...frame, sketch, params: new URLSearchParams() }),
          ),
        );
        const hash = createHash('sha256');

        frames.forEach((frame, index) => hash.update(JSON.stringify(frame)).update(pictures[index]?.png ?? ''));

        const first = pictures[0];

        return [
          state,
          { hash: hash.digest('hex'), shot: first ? onGroundOf(first.png, first.ground) : Buffer.alloc(0) },
        ];
      } catch {
        return state;
      }
    },
  });

  return {
    states: new Map(drawn.filter((entry) => typeof entry !== 'string')),
    failed: new Set(drawn.filter((entry) => typeof entry === 'string')),
  };
};

const sameInEveryState = (drawn: Drawn, other: Drawn) =>
  drawn.states.size > 0 &&
  drawn.states.size === other.states.size &&
  [...drawn.states].every(([state, { hash }]) => other.states.get(state)?.hash === hash) &&
  drawn.failed.size === other.failed.size &&
  [...drawn.failed].every((state) => other.failed.has(state));

const samePixels = async (boxOf: BoxOf, pair: [DrawnState, DrawnState]) =>
  (await boxOf(pair[0].shot, pair[1].shot)).length === 0;

const firstChangeOf = async (boxOf: BoxOf, pair: { drawn: Drawn; current: Drawn | null }) => {
  for (const [state, picture] of pair.drawn.states) {
    const before = pair.current?.states.get(state);

    if (!before || !(await samePixels(boxOf, [before, picture]))) return { state, picture };
  }

  return null;
};

const likeOf = (drawn: Drawn) => (drawn.name === AKTUELL ? AKTUELL : `variant ${drawn.name}`);

export type IdenticalRender = ReadyFinding & { variant: string; sibling: string | null; everyState: boolean };

const refusalsOf = async (options: {
  variants: Drawn[];
  current: Drawn | null;
  of: string;
  part: string;
  boxOf: BoxOf;
}): Promise<IdenticalRender[]> => {
  const { variants, current, of, part, boxOf } = options;
  const refusals: IdenticalRender[] = [];

  for (const [index, drawn] of variants.entries()) {
    const earlier = variants.slice(0, index);
    const later = variants
      .slice(index + 1)
      .filter((other) => !(sameInEveryState(other, drawn) && sameInEveryState(drawn, other)));
    const others = [...earlier, ...later, ...(current && variants.length > 1 ? [current] : [])];
    const twin = others.find((other) => sameInEveryState(drawn, other));

    if (!twin) {
      if (current && sameInEveryState(drawn, current)) continue;

      const shown = await firstChangeOf(boxOf, { drawn, current });
      let like: { other: Drawn; first: { state: string } } | undefined;

      for (const other of shown ? earlier : []) {
        const first = await firstChangeOf(boxOf, { drawn: other, current });

        if (shown && first && (await samePixels(boxOf, [first.picture, shown.picture]))) {
          like = { other, first };
          break;
        }
      }

      if (shown && like)
        refusals.push({
          variant: drawn.name,
          sibling: like.other.name === AKTUELL ? null : like.other.name,
          everyState: false,
          scope: { part, variants: [drawn.name, like.other.name], states: [shown.state, like.first.state] },
          line: `variant ${drawn.name}${of} first changes ${shown.state}, which draws the same pixels as ${likeOf(like.other)} draws at its first change ${like.first.state}, so the Studio sketch view shows identical frames - redraw it`,
        });

      continue;
    }

    refusals.push({
      variant: drawn.name,
      sibling: twin.name === AKTUELL ? null : twin.name,
      everyState: true,
      scope: {
        part,
        variants: twin.name === AKTUELL ? [drawn.name] : [drawn.name, twin.name],
        states: [...drawn.states.keys()],
      },
      line: `variant ${drawn.name}${of} draws the same pixels as ${likeOf(twin)} in every state (${[...drawn.states.keys()].join(', ')}) - it adds nothing visible: redraw it`,
    });
  }

  return refusals;
};

/**
 * The renders of `sketch` that refuse it: all but the `new` variant of an edit sketch drawing like the product's part,
 * which it is by construction.
 */
export const refusingRendersOf = (sketch: Pick<Sketch, 'target' | 'layer' | 'name'>, renders: IdenticalRender[]) =>
  isEditSketch(sketch)
    ? renders.filter((render) => !(render.variant === EDIT_NEW && render.everyState && render.sibling === null))
    : renders;

/**
 * One line per live variant of the sketch that draws every state of a target pixel for pixel like another live
 * variant, or like the product's part when the sketch has more than one live variant. Of two variants that draw
 * alike in every state, only the later one is named. A variant that fails to load is named as not compared. A lone variant like the product is a change without a visible
 * difference, which `sketch ready` merges on its own, so it is never named; nor is the `new` variant of an edit sketch
 * drawing like the product. A state that fails to draw counts as
 * different. Any other variant is named when its first changed state, in its own state order, draws like the first
 * changed state of an earlier variant. "Changed" and "draws like" there are the pixel diff of `design shot` (`boxOf`),
 * at the frame a shot draws: the first preset or width, no interaction.
 */
export const identicalRenderLinesOf = async (options: Parameters<typeof identicalRendersOf>[0]): Promise<string[]> =>
  refusingRendersOf(options.sketch, await identicalRendersOf(options)).map((render) => render.line);

/**
 * The variants `identicalRenderLinesOf` names, each with the sibling variant it draws like in its first changed state
 * (`null` when it draws like the product's part) and its line, which starts with the sketch's target.
 */
export const identicalRendersOf = async (options: Omit<Parameters<typeof sketchRendersOf>[0], 'lookAlike'>) =>
  (await sketchRendersOf(options)).identical;

/**
 * The variants `identicalRendersOf` names, the refusals of `alikePairFindingsOf` for the pairs not named there and of
 * `referenceElementFindingsOf` for the variants that keep a reference look and, with `lookAlike`, the warnings of `lookAlikeWarningsOf` for each target, from one shot of each state.
 */
export const sketchRendersOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
  pictureOf: PictureOf;
  boxOf: BoxOf;
  lookAlike?: boolean;
  listWidth?: number;
}): Promise<{ identical: IdenticalRender[]; lookAlike: string[]; alike: ReadyFinding[]; dropped: ReadyFinding[] }> => {
  const { product, sketch, load, pictureOf, boxOf } = options;
  const lookAlike: string[] = [];
  const alike: ReadyFinding[] = [];
  const dropped: ReadyFinding[] = [];
  const live = sketch.variants.filter((variant) => !rejectionOf(sketch, variant));
  const loadOnly = live.length < 2 && !options.lookAlike && !sketch.reference?.keeps?.length;
  const found: IdenticalRender[] = [];
  const notCompared: IdenticalRender[] = [];

  for (const part of sketch.targets) {
    const variants: Drawn[] = [];

    for (const variant of live) {
      const file = overlaySketch({ product, sketch, variant }).parts.find((entry) => partKeyOf(entry) === part)?.file;
      const drawn = file
        ? await drawingOf({
            product,
            part,
            file,
            sketch: { target: sketch.target, variant },
            load,
            pictureOf,
            loadOnly,
          })
        : null;

      if (drawn && 'states' in drawn) variants.push({ name: variant, ...drawn });
      else if (drawn)
        notCompared.push({
          variant,
          sibling: null,
          everyState: false,
          line: `${sketch.target} variant ${variant}${sketch.targets.length > 1 ? ` ${part}` : ''} was not compared: it failed to load (${drawn.problem})`,
        });
    }

    if (loadOnly) continue;

    if (part === sketch.target)
      dropped.push(...referenceElementFindingsOf({ sketch, productDir: product.dir, part: sketch.target, variants }));

    const file = product.parts.find((entry) => partKeyOf(entry) === part)?.file;
    const drawnNow = file ? await drawingOf({ product, part, file, sketch: null, load, pictureOf }) : null;
    const now = drawnNow && 'states' in drawnNow ? drawnNow : null;
    const of = sketch.targets.length > 1 ? ` ${part}` : '';

    const current = now ? { name: AKTUELL, ...now } : null;

    if (options.lookAlike)
      lookAlike.push(
        ...(await lookAlikeWarningsOf({
          target: `${sketch.target}${of}`,
          variants,
          current,
          boxOf,
          listWidth: options.listWidth,
        })),
        ...(part === sketch.target
          ? referenceShapeWarningsOf({ sketch, productDir: product.dir, part: sketch.target, variants })
          : []),
      );

    const refusals = await refusalsOf({ variants, current, of, part, boxOf });

    for (const render of refusals) found.push({ ...render, line: `${sketch.target} ${render.line}` });

    alike.push(
      ...(await alikePairFindingsOf({
        part,
        target: `${sketch.target}${of}`,
        rounds: sketch.rounds.map((round) => ({
          asks: round.asks,
          variants: variants.filter((drawn) => sketch.variantInfo[drawn.name]?.round === round.key),
        })),
        current,
        boxOf,
        twins: (one, other) =>
          refusals.some(
            (render) =>
              (render.variant === one && render.sibling === other) ||
              (render.variant === other && render.sibling === one),
          ),
      })),
    );
  }

  return { identical: [...found, ...notCompared], lookAlike, alike, dropped };
};
