export const FALLBACK_CASE_FRAME_WIDTH = 390;

export const caseFrameWidthOf = (productWidths: readonly number[]) =>
  productWidths.length ? Math.min(...productWidths) : FALLBACK_CASE_FRAME_WIDTH;

/** The widest width every one of `keys` has reported, or null while one has not or all reported nothing. */
export const widestReportedOf = (reported: ReadonlyMap<string, number>, keys: readonly string[]) => {
  if (!keys.length || !keys.every((key) => reported.has(key))) return null;

  const widest = Math.max(...keys.map((key) => reported.get(key) ?? 0));

  return widest > 0 ? widest : null;
};
