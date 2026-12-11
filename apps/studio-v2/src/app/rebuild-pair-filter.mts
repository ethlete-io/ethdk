export const PAIR_PARAM = 'pair';

/** The pairs named by `pair` query parameters; all pairs when the query names none. */
export const pairsOfQuery = <T extends { id: string }>(pairs: readonly T[], search: string): T[] => {
  const only = new URLSearchParams(search).getAll(PAIR_PARAM);
  if (!only.length) return [...pairs];
  const wanted = new Set(only);

  return pairs.filter((pair) => wanted.has(pair.id));
};

/** Splits `ids` into `count` lanes of consecutive ids that differ in size by at most one. */
export const lanesOf = <T,>(ids: readonly T[], count: number): T[][] => {
  const lanes = Math.max(1, Math.min(count, ids.length));
  const size = Math.ceil(ids.length / lanes);

  return Array.from({ length: lanes }, (_, lane) => ids.slice(lane * size, (lane + 1) * size)).filter(
    (chunk) => chunk.length,
  );
};
