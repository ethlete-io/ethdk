import { ResolvedProduct } from '../resolve-product';
import { isNewPartSketch, liveVariantsOf, NEW_PART_VARIANTS, Sketch } from './sketch';

/** Why `sketch ready` refuses the exploration of a new part with fewer than three live directions, or `null` once one is chosen. */
export const newPartAlternativesProblemOf = ({ product, sketch }: { product: ResolvedProduct; sketch: Sketch }) => {
  if (!isNewPartSketch(product, sketch.targets) || sketch.direction) return null;

  const live = liveVariantsOf(sketch);

  return live.length < 3
    ? `${sketch.target} holds ${live.length === 0 ? 'no live variant' : `${live.length} live (${live.join(', ')})`}: ${NEW_PART_VARIANTS} - add the rest with sketch variant`
    : null;
};

/** The one refusal for variants that do not differ: drawn pixel for pixel alike, or only a colour or size swap apart. */
export const variantsAlikeRefusalOf = (target: string, lines: string[]) =>
  lines.length > 0 ? `${lines.join('\n')}\n${target} draws variants alike - fix them before ready` : null;
