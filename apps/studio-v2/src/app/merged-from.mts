import type { PartSummary } from './sketch.types.ts';

/** What the view of a merged part says about where it came from; names only what the merge stored. */
export const mergedFromOf = ({ variant, round }: Pick<PartSummary, 'variant' | 'round'>) =>
  variant
    ? `Gemergt aus Richtung ${variant}${round ? `, Runde ${round}` : ''}`
    : 'Gemergt, die Richtung ist nicht festgehalten';
