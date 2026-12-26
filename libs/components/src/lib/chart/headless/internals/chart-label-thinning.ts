const LABEL_CHAR_WIDTH = 7;
const LABEL_PADDING = 12;
const VALUE_LABEL_PADDING = 4;
const MIN_AUTO_SPACING = 24;
const MAX_AUTO_SPACING = 96;
const STACKED_LABEL_SPACING = 20;
const STRIDE_EPSILON = 1e-9;

const longestLength = (texts: readonly string[]) => texts.reduce((max, text) => Math.max(max, [...text].length), 0);

export const estimateCategoryLabelSpacing = (texts: readonly string[], direction: 'horizontal' | 'vertical') => {
  if (direction === 'vertical') return STACKED_LABEL_SPACING;

  return Math.min(
    MAX_AUTO_SPACING,
    Math.max(MIN_AUTO_SPACING, longestLength(texts) * LABEL_CHAR_WIDTH + LABEL_PADDING),
  );
};

export const createCategoryLabelStride = (step: number, spacing: number) => {
  if (!(step > 0) || !(spacing > 0)) return 1;

  return Math.max(1, Math.ceil(spacing / step - STRIDE_EPSILON));
};

export type ValueLabelThinningOptions = {
  texts: readonly string[];
  step: number;
  zeroIndex: number;
};

export const createValueLabelFilter = ({ texts, step, zeroIndex }: ValueLabelThinningOptions) => {
  const spacing = longestLength(texts) * LABEL_CHAR_WIDTH + VALUE_LABEL_PADDING;
  const farthest = Math.max(1, zeroIndex, texts.length - 1 - zeroIndex);
  const stride = Math.min(farthest, createCategoryLabelStride(step, spacing));

  return (index: number) => (index - zeroIndex) % stride === 0;
};
