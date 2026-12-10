export type LayoutReportInput = {
  sketchKey: string;
  direction: string;
  frameWidth: number | null;
  elements: { kind: string; label: string }[];
  values?: Record<string, unknown> | null;
};

const CHANGE_CASE = ':nachher';

const shortHashOf = (text: string) => {
  let hash = 5381;

  for (let index = 0; index < text.length; index++) hash = (hash * 33) ^ text.charCodeAt(index);

  return (hash >>> 0).toString(36);
};

export const layoutReportOf = ({ sketchKey, direction, frameWidth, elements, values }: LayoutReportInput) => {
  const changeCase = sketchKey.endsWith(CHANGE_CASE);
  const key = changeCase ? sketchKey.slice(0, -CHANGE_CASE.length) : sketchKey;

  if (key.includes(':')) return null;

  const [product, sketch] = key.split('/');

  if (!product || !sketch) return null;

  const width = `w${frameWidth ?? 0}`;
  const cell =
    changeCase && values && Object.keys(values).length ? `${width}-${shortHashOf(JSON.stringify(values))}` : width;

  return { product, sketch, direction, cell, elements };
};
