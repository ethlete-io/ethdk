export const NARROWEST_CHECK_WIDTH = 320;

export const checkWidthsOf = (productWidths: readonly number[]) =>
  [...new Set([...productWidths, NARROWEST_CHECK_WIDTH])].sort((a, b) => a - b);
