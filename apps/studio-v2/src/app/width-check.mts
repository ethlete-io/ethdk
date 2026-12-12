export const NARROWEST_CHECK_WIDTH = 320;

export const checkWidthsOf = (productWidths: readonly number[]) =>
  [...new Set([...productWidths, NARROWEST_CHECK_WIDTH])].sort((a, b) => a - b);

export const widthHintOf = (checks: readonly { width: number; contentWidth: number }[]) => {
  const overflowing = checks
    .filter(({ width, contentWidth }) => contentWidth > width)
    .sort((a, b) => a.width - b.width)
    .map(({ width, contentWidth }) => `${width} px (braucht ${contentWidth} px)`);

  return overflowing.length ? `Zu breit für ${overflowing.join(', ')}` : null;
};
