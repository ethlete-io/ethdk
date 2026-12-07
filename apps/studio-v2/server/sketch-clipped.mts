const clippedBy = new Map<string, string[]>();

const keyOf = (product: string, sketch: string, direction: string) => `${product}/${sketch}/${direction}`;

export const recordClipped = (product: string, sketch: string, direction: string, elements: string[]) => {
  if (elements.length) clippedBy.set(keyOf(product, sketch, direction), elements);
  else clippedBy.delete(keyOf(product, sketch, direction));
};

/** The elements the live cell of a direction reports as cut off, empty when it reports none. */
export const clippedOf = (product: string, sketch: string, direction: string) =>
  clippedBy.get(keyOf(product, sketch, direction)) ?? [];
