import { aspectRatioOf } from './studio-image.ts';

const PLACEHOLDER_WIDTH = 600;

/** The hue (0-359) Studio paints the placeholder of `id` in: the same id always gets the same hue. */
export const placeholderHueOf = (id: string) => {
  let hash = 0x811c9dc5;
  for (const char of id) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193);

  return Math.floor((((hash >>> 0) * 0.618033988749895) % 1) * 360);
};

/** The inline style of a placeholder for `id`: a gradient in its own hue, so colour and material can be judged without the real file. */
export const placeholderStyleOf = (id: string): Record<string, string> => {
  const hue = placeholderHueOf(id);

  return {
    'background-image': `linear-gradient(145deg, oklch(0.74 0.15 ${hue}), oklch(0.46 0.16 ${(hue + 40) % 360}))`,
  };
};

/** The `data:` URL of the placeholder image of `id`: its hue's gradient in the aspect's box. */
export const placeholderSrcOf = ({ id, aspect }: { id: string; aspect: string | undefined }) => {
  const [across = 3, down = 2] = aspectRatioOf(aspect)?.split(' / ').map(Number) ?? [];
  const height = Math.round((PLACEHOLDER_WIDTH * down) / across);
  const hue = placeholderHueOf(id);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PLACEHOLDER_WIDTH}" height="${height}" viewBox="0 0 ${PLACEHOLDER_WIDTH} ${height}">` +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    `<stop offset="0" stop-color="oklch(0.74 0.15 ${hue})"/>` +
    `<stop offset="1" stop-color="oklch(0.46 0.16 ${(hue + 40) % 360})"/>` +
    '</linearGradient></defs>' +
    `<rect width="${PLACEHOLDER_WIDTH}" height="${height}" fill="url(#g)"/></svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};
