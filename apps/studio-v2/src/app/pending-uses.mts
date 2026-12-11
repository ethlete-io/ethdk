type EditSketch = { product: string; id: string; change: { part: string } | null };

export type PendingUse = { part: string; sketch: string };

/** The parts a page uses that have an open edit sketch, with the id of that sketch, in the order of `uses`. */
export const pendingUsesOf = (uses: string[], sketches: EditSketch[], product: string): PendingUse[] =>
  uses.flatMap((part) => {
    const open = sketches.find((sketch) => sketch.product === product && sketch.change?.part === part);

    return open ? [{ part, sketch: open.id }] : [];
  });
