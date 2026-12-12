export const FALLBACK_CASE_FRAME_WIDTH = 390;

export const caseFrameWidthOf = (productWidths: readonly number[]) =>
  productWidths.length ? Math.min(...productWidths) : FALLBACK_CASE_FRAME_WIDTH;
