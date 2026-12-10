type WidthSource = { productWidths: readonly number[]; containers: readonly { user: string; width: number | null }[] };

/** The widths a user's change pair is drawn at: each container width the user gives the part, the widest product width where it is unknown. */
export const userWidthsOf = (sketch: WidthSource, part: string) => {
  const fallback = sketch.productWidths.length ? Math.max(...sketch.productWidths) : null;
  const widths = sketch.containers.filter((container) => container.user === part).map(({ width }) => width ?? fallback);

  return widths.length ? [...new Set(widths)] : [fallback];
};
