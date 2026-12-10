/** The pairs the ready view shows: an unchanged merged user folds into the "unverändert" line, the changed part never. */
export const shownUserPairsOf = <T extends { part: string; ownPart?: boolean }>(pairs: T[], unchanged: string[]) => {
  const folded = new Set(unchanged);

  return pairs.filter((pair) => pair.ownPart || !folded.has(pair.part));
};
