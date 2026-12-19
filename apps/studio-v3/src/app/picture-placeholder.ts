import { aspectRatioOf, placeholderHueOf } from './free-section';

const PLACEHOLDER_WIDTH = 600;

const xmlTextOf = (text: string) =>
  text.replace(/[<>&"]/gu, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[char] ?? char);

/** The `data:` URL of the placeholder image of `id`: its hue's gradient in the aspect's box, with the label in the corner. */
export const placeholderSrcOf = ({ id, label, aspect }: { id: string; label: string; aspect: string | undefined }) => {
  const [across = 3, down = 2] = aspectRatioOf(aspect)?.split(' / ').map(Number) ?? [];
  const height = Math.round((PLACEHOLDER_WIDTH * down) / across);
  const hue = placeholderHueOf(id);
  const text = label
    ? `<text x="24" y="48" font-family="sans-serif" font-size="28" fill="white" stroke="rgb(0 0 0 / 0.55)" stroke-width="8" paint-order="stroke">${xmlTextOf(label)}</text>`
    : '';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PLACEHOLDER_WIDTH}" height="${height}" viewBox="0 0 ${PLACEHOLDER_WIDTH} ${height}">` +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    `<stop offset="0" stop-color="oklch(0.74 0.15 ${hue})"/>` +
    `<stop offset="1" stop-color="oklch(0.46 0.16 ${(hue + 40) % 360})"/>` +
    '</linearGradient></defs>' +
    `<rect width="${PLACEHOLDER_WIDTH}" height="${height}" fill="url(#g)"/>${text}</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};
