export type BoardIcon = { name: string; svg: string; grid: number; stroke: number | null; own: boolean };

const VIEW_BOX = /\bviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/u;
const STROKE_WIDTH = /\bstroke-width\s*=\s*["']([\d.]+)["']/u;

/** The larger side of the icon's viewBox; 24 for an svg without one. */
export const gridOf = (svg: string) => {
  const [, width, height] = VIEW_BOX.exec(svg) ?? [];

  return width && height ? Math.max(Number(width), Number(height)) : 24;
};

/** The first stroke width the svg declares, in its own grid units; null for an icon drawn as filled shapes only. */
export const strokeOf = (svg: string) => {
  const match = STROKE_WIDTH.exec(svg);

  return match?.[1] ? Number(match[1]) : null;
};

/** The stroke width a 24 px icon draws, rounded to a tenth of a pixel. */
export const strokePxOf = (icon: Pick<BoardIcon, 'stroke' | 'grid'>, size = 24) =>
  icon.stroke === null ? null : Math.round(((icon.stroke * size) / icon.grid) * 10) / 10;

/** Each inherited icon with the product's own file in its place, and the own files that replace no SDK icon. */
export const iconBoardOf = (
  sdk: readonly { name: string; data: string }[],
  overrides: readonly { name: string; svg: string }[],
) => {
  const own = new Map(overrides.map(({ name, svg }) => [name, svg]));
  const icons: BoardIcon[] = sdk.map(({ name, data }) => {
    const svg = own.get(name) ?? data;

    return { name, svg, grid: gridOf(svg), stroke: strokeOf(svg), own: own.has(name) };
  });
  const names = new Set(sdk.map(({ name }) => name));

  return {
    icons,
    unmatched: overrides.filter(({ name }) => !names.has(name)).map(({ name }) => name),
    ...strokeSummaryOf(icons),
  };
};

/** The icons the board shows: those the product's parts use and those it draws itself; the drawn ones get the details. */
export const shownIconsOf = (icons: readonly BoardIcon[], used: readonly string[]) => ({
  shown: icons.filter((icon) => icon.own || used.includes(icon.name)),
  drawn: icons.filter((icon) => icon.own),
});

/** The most common stroke of `icons` in px, the ones that differ, and the filled ones without a stroke. */
export const strokeSummaryOf = (icons: readonly BoardIcon[]) => {
  const common = mostCommonOf(icons.map((icon) => strokePxOf(icon)).filter((px) => px !== null));

  return {
    commonStroke: common,
    strokeOutliers: icons.filter((icon) => {
      const px = strokePxOf(icon);

      return px !== null && common !== null && px !== common;
    }),
    filled: icons.filter((icon) => icon.stroke === null),
  };
};

const mostCommonOf = (values: number[]) => {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);

  return [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
};
