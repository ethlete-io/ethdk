const LABEL_CHAR_WIDTH = 7;
const TIGHT_LABEL_CHAR_WIDTH = 6.2;
const LABEL_PADDING = 12;
const VALUE_LABEL_PADDING = 4;
const EDGE_LABEL_ROOM = 18;
const MIN_AUTO_SPACING = 24;
const MAX_AUTO_SPACING = 96;
const STACKED_LABEL_SPACING = 20;
const STRIDE_EPSILON = 1e-9;

const DEFAULT_FONT_SIZE = 12;

export const readLabelScale = (element: HTMLElement, fontSizeProperty: string) => {
  const value = getComputedStyle(element).getPropertyValue(fontSizeProperty).trim();

  return value.endsWith('px') ? parseFloat(value) / DEFAULT_FONT_SIZE : 1;
};

const longestLength = (texts: readonly string[]) => texts.reduce((max, text) => Math.max(max, [...text].length), 0);

export const estimateCategoryLabelSpacing = (
  texts: readonly string[],
  { direction, scale = 1 }: { direction: 'horizontal' | 'vertical'; scale?: number },
) => {
  if (direction === 'vertical') return STACKED_LABEL_SPACING;

  const spacing = longestLength(texts) * LABEL_CHAR_WIDTH + LABEL_PADDING;

  return scale * Math.min(MAX_AUTO_SPACING, Math.max(MIN_AUTO_SPACING, spacing));
};

export const createCategoryLabelStride = (step: number, spacing: number) => {
  if (!(step > 0) || !(spacing > 0)) return 1;

  return Math.max(1, Math.ceil(spacing / step - STRIDE_EPSILON));
};

export type ValueLabelThinningOptions = {
  texts: readonly string[];
  step: number;
  zeroIndex: number;
  /** The label font size as a multiple of the default 12px. */
  scale?: number;
};

export const createValueLabelFilter = ({ texts, step, zeroIndex, scale = 1 }: ValueLabelThinningOptions) => {
  const edgeRoom = EDGE_LABEL_ROOM * scale;
  const plotWidth = step * (texts.length - 1);
  const farthest = Math.max(1, zeroIndex, texts.length - 1 - zeroIndex);

  const boxesFor = (charWidth: number) =>
    texts.map((text, index) => {
      const width = [...text].length * charWidth * scale;
      const start = Math.max(-edgeRoom, Math.min(index * step - width / 2, plotWidth + edgeRoom - width));

      return { start, end: start + width };
    });

  const boxes = boxesFor(LABEL_CHAR_WIDTH);
  const tightBoxes = boxesFor(TIGHT_LABEL_CHAR_WIDTH);

  const isShownAt = (index: number, stride: number) => (index - zeroIndex) % stride === 0;

  const isClearAt = (stride: number) => {
    const shown = boxes.filter((_, index) => isShownAt(index, stride));

    return shown.every((box, index) => {
      const previous = shown[index - 1];

      return !previous || box.start - previous.end >= VALUE_LABEL_PADDING;
    });
  };

  const spacing = longestLength(texts) * LABEL_CHAR_WIDTH * scale + VALUE_LABEL_PADDING;
  let stride = Math.min(farthest, createCategoryLabelStride(step, spacing));

  while (stride < farthest && !isClearAt(stride)) stride++;

  const zeroBox = tightBoxes[zeroIndex];
  const overlapsZero = (index: number) => {
    const box = tightBoxes[index];

    return !!box && !!zeroBox && index !== zeroIndex && box.start < zeroBox.end && zeroBox.start < box.end;
  };

  return (index: number) => isShownAt(index, stride) && !overlapsZero(index);
};
