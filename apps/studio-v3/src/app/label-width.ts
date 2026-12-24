const LABEL_PADDING = 12;

/** Measures a frame title as the canvas draws it at full size: the text size of `body` plus the padding of the title. */
export const labelWidthMeterOf = (document: Document) => {
  const context = new OffscreenCanvas(1, 1).getContext('2d');
  const widths = new Map<string, number>();

  return (label: string) => {
    if (!context) return 0;
    const { fontSize, fontFamily } = getComputedStyle(document.body);
    const font = `${fontSize} ${fontFamily}`;
    const key = `${font}|${label}`;
    const known = widths.get(key);
    if (known !== undefined) return known;
    context.font = font;
    const width = context.measureText(label).width + LABEL_PADDING;
    widths.set(key, width);

    return width;
  };
};
