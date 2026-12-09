export type LayoutReportInput = {
  sketchKey: string;
  direction: string;
  frameWidth: number | null;
  elements: { kind: string; label: string }[];
};

export const layoutReportOf = ({ sketchKey, direction, frameWidth, elements }: LayoutReportInput) => {
  if (sketchKey.includes(':')) return null;

  const [product, sketch] = sketchKey.split('/');

  if (!product || !sketch) return null;

  return { product, sketch, direction, cell: `w${frameWidth ?? 0}`, elements };
};
