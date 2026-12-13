type HintedDirection = { readyHints?: string[] };

/** A direction as its grid cells get it: the grid head carries the description, cost and ready hints. */
export const cellDirectionOf = <T extends HintedDirection>(
  direction: T,
): Omit<T, 'description' | 'cost' | 'readyHints'> & { description: null; cost: null; readyHints: string[] } => ({
  ...direction,
  description: null,
  cost: null,
  readyHints: [],
});
