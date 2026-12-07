import { ResolvedProduct } from '../resolve-product';
import { isNewPartSketch, liveVariantsOf, NEW_PART_VARIANTS, Sketch } from './sketch';

/**
 * Why `sketch ready` refuses the exploration of a new part, or of a seed the user sent to explore, with fewer than three
 * live directions; `null` once one is chosen.
 */
export const newPartAlternativesProblemOf = ({ product, sketch }: { product: ResolvedProduct; sketch: Sketch }) => {
  if (sketch.direction) return null;
  if (!isNewPartSketch(product, sketch.targets) && sketch.seed?.choice !== 'explore') return null;

  const live = liveVariantsOf(sketch);

  return live.length < 3
    ? `${sketch.target} holds ${live.length === 0 ? 'no live variant' : `${live.length} live (${live.join(', ')})`}: ${sketch.seed?.choice === 'explore' ? 'the user asked for 3 clearly different directions first ("Erst 3 Richtungen")' : NEW_PART_VARIANTS} - add the rest with sketch variant`
    : null;
};

/** The one refusal for variants that do not differ: drawn pixel for pixel alike, or only a colour or size swap apart. */
export const variantsAlikeRefusalOf = (target: string, lines: string[]) =>
  lines.length > 0 ? `${lines.join('\n')}\n${target} draws variants alike - fix them before ready` : null;
