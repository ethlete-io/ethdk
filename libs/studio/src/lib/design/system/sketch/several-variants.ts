import { ResolvedProduct } from '../resolve-product';
import { isNewPartSketch, NEW_PART_VARIANTS, rejectionOf, Sketch } from './sketch';

/** Why `sketch ready` refuses a new-part sketch with fewer than two live variants, or `null`. */
export const newPartAlternativesProblemOf = ({ product, sketch }: { product: ResolvedProduct; sketch: Sketch }) => {
  if (sketch.parent !== undefined || !isNewPartSketch(product, sketch.targets)) return null;

  const live = sketch.variants.filter((variant) => !rejectionOf(sketch, variant));

  return live.length < 2
    ? `${sketch.target} holds ${live.length === 1 ? `one live variant (${live[0]})` : 'no live variant'}: ${NEW_PART_VARIANTS} - add one with sketch variant`
    : null;
};

/** The one refusal for variants that do not differ: drawn pixel for pixel alike, or only a colour or size swap apart. */
export const variantsAlikeRefusalOf = (target: string, lines: string[]) =>
  lines.length > 0 ? `${lines.join('\n')}\n${target} draws variants alike - fix them before ready` : null;
