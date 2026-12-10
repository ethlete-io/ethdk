export type Rgba = readonly [number, number, number, number];

const AA_RATIO = 4.5;
const LARGE_RATIO = 3;
const LARGE_PX = 24;
const LARGE_BOLD_PX = 18.66;
const BOLD_WEIGHT = 700;

const over = (top: Rgba, bottom: Rgba): Rgba => {
  const alpha = top[3] + bottom[3] * (1 - top[3]);
  if (!alpha) return [0, 0, 0, 0];

  const channel = (index: 0 | 1 | 2) => (top[index] * top[3] + bottom[index] * bottom[3] * (1 - top[3])) / alpha;

  return [channel(0), channel(1), channel(2), alpha];
};

const luminanceOf = ([r, g, b]: Rgba) => {
  const linear = (channel: number) => {
    const c = channel / 255;

    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };

  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};

const ratioOf = (a: Rgba, b: Rgba) => {
  const [light, dark] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => y - x);

  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
};

/** The WCAG AA ratio text of this size and weight needs: 3:1 from 24px, or from 18.66px bold; 4.5:1 below. */
export const requiredRatioOf = (fontPx: number, weight: number) =>
  fontPx >= LARGE_PX || (fontPx >= LARGE_BOLD_PX && weight >= BOLD_WEIGHT) ? LARGE_RATIO : AA_RATIO;

export type TextContrastInput = {
  text: Rgba;
  opacity: number;
  /** The background colours from the text's own element outward; the first opaque one ends the stack. */
  backgrounds: readonly Rgba[];
  /** What lies under the stack when no background in it is opaque. */
  base: Rgba;
  fontPx: number;
  weight: number;
};

/**
 * The contrast of a text against what it is drawn on, with the text faded by its own alpha and every opacity
 * above it; `null` when it meets WCAG AA for its size or is not visible at all.
 */
export const lowContrastOf = ({ text, opacity, backgrounds, base, fontPx, weight }: TextContrastInput) => {
  const alpha = text[3] * opacity;
  if (!alpha) return null;

  const opaque = backgrounds.findIndex((layer) => layer[3] >= 1);
  const stack = opaque === -1 ? backgrounds : backgrounds.slice(0, opaque + 1);
  const background = [...stack].reverse().reduce((under, layer) => over(layer, under), base);
  const ratio = ratioOf(over([text[0], text[1], text[2], alpha], background), background);
  const required = requiredRatioOf(fontPx, weight);

  return ratio < required ? { ratio: Math.floor(ratio * 10) / 10, required } : null;
};

/** The label of a low-contrast text: tag and text, then the measured and the needed ratio. */
export const contrastLabelOf = (element: string, { ratio, required }: { ratio: number; required: number }) =>
  `${element} ${ratio}:1 (braucht ${required}:1)`;
