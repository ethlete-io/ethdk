type HintedDirection = { readyHints?: string[]; drawnProblems?: string[] };

/** A direction as its grid cells get it: the grid head carries the description, cost, ready hints and drawn problems. */
export const cellDirectionOf = <T extends HintedDirection>(
  direction: T,
): Omit<T, 'description' | 'cost' | 'readyHints' | 'drawnProblems'> & {
  description: null;
  cost: null;
  readyHints: string[];
  drawnProblems: string[];
} => ({
  ...direction,
  description: null,
  cost: null,
  readyHints: [],
  drawnProblems: [],
});
