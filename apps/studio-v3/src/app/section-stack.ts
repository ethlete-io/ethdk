export type StackSection = {
  id: string;
  /** The height of what the section holds, without its head. */
  content: number;
  /** The height a person gave the section, head included. */
  height?: number;
  folded?: boolean;
};

export type SectionView = { height?: number; folded?: boolean };

export type SectionHeights = Record<string, number>;

export const SECTION_HEAD = 32;

const ROW = 32;

/** The smallest height of an open section that holds as much: its head and two rows. */
export const SECTION_MIN = SECTION_HEAD + 2 * ROW;

export const SECTION_STEP = ROW;

export const stackMinHeightOf = (count: number) => count * SECTION_HEAD;

const totalOf = (heights: readonly number[]) => heights.reduce((total, height) => total + height, 0);

const demandOf = ({ content }: StackSection) => SECTION_HEAD + content;

/** The largest height every one of `demands` may take so that they fill `available` at most. */
const levelOf = (demands: readonly number[], available: number) => {
  let left = available;
  const sorted = [...demands].sort((a, b) => a - b);
  for (const [index, demand] of sorted.entries()) {
    const share = left / (sorted.length - index);
    if (demand > share) return share;
    left -= demand;
  }

  return Infinity;
};

/** The heights of `targets` scaled to fill `available`, none below its `least`. */
const scaledTo = (targets: readonly { height: number; least: number }[], available: number) => {
  const held = new Set<number>();
  for (;;) {
    const free = targets.filter((_, index) => !held.has(index));
    const taken = totalOf(targets.map(({ least }, index) => (held.has(index) ? least : 0)));
    const factor = (available - taken) / totalOf(free.map(({ height }) => height));
    const short = targets.flatMap(({ height, least }, index) =>
      !held.has(index) && height * factor < least ? [index] : [],
    );
    if (!short.length || short.length === free.length)
      return targets.map(({ height, least }, index) => (held.has(index) ? least : Math.max(least, height * factor)));
    for (const index of short) held.add(index);
  }
};

/** The height of each section, head included, so that the stack fills `available`. */
export const sectionHeightsOf = (sections: readonly StackSection[], available: number): SectionHeights => {
  const open = sections.filter(({ folded }) => !folded);
  const free = available - (sections.length - open.length) * SECTION_HEAD;
  const fair = free / open.length;
  const min = Math.max(SECTION_HEAD, Math.min(SECTION_MIN, fair));
  const resized = open.flatMap((section) => {
    const { id, height } = section;
    if (height === undefined) return [];
    const least = Math.min(min, demandOf(section));

    return [{ id, least, height: Math.max(least, height) }];
  });
  const loose = open.filter(({ height }) => height === undefined);
  const demands = loose.map(demandOf);
  const wanted = resized.map(({ height }) => height);
  const room = loose.length
    ? Math.max(free - totalOf(wanted), totalOf(demands.map((demand) => Math.min(demand, fair))))
    : 0;
  const level = Math.max(min, levelOf(demands, room));
  const looseHeights = demands.map((demand) => Math.min(demand, level));
  const rest = Math.max(0, room - totalOf(looseHeights));
  const resizedHeights = scaledTo(resized, free - room);

  return Object.fromEntries([
    ...sections.map(({ id }) => [id, SECTION_HEAD]),
    ...resized.map(({ id }, index) => [id, resizedHeights[index]]),
    ...loose.map(({ id }, index) => [id, (looseHeights[index] ?? min) + (index === loose.length - 1 ? rest : 0)]),
  ]);
};

/** The heights after the border on top of section `below` moved down `by` pixels: what the sections on one side lose, nearest first, the nearest on the other side gains. */
export const movedBorder = (
  sections: readonly StackSection[],
  { heights, below, by }: { heights: SectionHeights; below: string; by: number },
): SectionHeights => {
  const at = sections.findIndex(({ id }) => id === below);
  const openIn = (part: readonly StackSection[]) => part.filter(({ folded }) => !folded).map(({ id }) => id);
  const above = openIn(sections.slice(0, at)).reverse();
  const under = openIn(sections.slice(at));
  const [gaining, losing] = by > 0 ? [above, under] : [under, above];
  const [gains] = gaining;
  if (!gains) return heights;

  const next = { ...heights };
  let left = Math.abs(by);
  for (const id of losing) {
    const height = heights[id] ?? 0;
    const taken = Math.min(left, Math.max(0, height - SECTION_MIN));
    next[id] = height - taken;
    left -= taken;
  }
  next[gains] = (heights[gains] ?? 0) + Math.abs(by) - left;

  return next;
};

/** `views` after a border was moved: only a section whose height changed gets one of its own. */
export const keptViews = (
  sections: readonly StackSection[],
  { heights, moved, views }: { heights: SectionHeights; moved: SectionHeights; views: Record<string, SectionView> },
): Record<string, SectionView> => ({
  ...views,
  ...Object.fromEntries(
    sections
      .filter(({ id, height, folded }) => !folded && (height !== undefined || moved[id] !== heights[id]))
      .map(({ id }) => [id, { ...views[id], height: moved[id] }]),
  ),
});
