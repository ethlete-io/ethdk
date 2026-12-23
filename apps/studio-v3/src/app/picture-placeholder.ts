import { aspectRatioOf } from './studio-image.ts';

const PLACEHOLDER_WIDTH = 600;

/** The one neutral grey of a missing picture: a mid grey that stands on light and on dark pages. */
export const PLACEHOLDER_COLOUR = 'oklch(0.58 0 0)';

/** The `data:` URL of a missing picture: a neutral area in the aspect's box, `3:2` without one. */
export const placeholderSrcOf = (aspect: string | undefined) => {
  const [across = 3, down = 2] = aspectRatioOf(aspect)?.split(' / ').map(Number) ?? [];
  const height = Math.round((PLACEHOLDER_WIDTH * down) / across);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PLACEHOLDER_WIDTH}" height="${height}" viewBox="0 0 ${PLACEHOLDER_WIDTH} ${height}">` +
    `<rect width="${PLACEHOLDER_WIDTH}" height="${height}" fill="${PLACEHOLDER_COLOUR}"/></svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};
