import type { Rect } from './cut-edge.mts';

export type Section = { key: string; label: string };

export type PaintedBox = { label: string; section: Section | null; box: Rect };

const MIN_OVERLAP = 1;

const overlaps = (a: Rect, b: Rect) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > MIN_OVERLAP &&
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > MIN_OVERLAP;

/**
 * One entry per decoration layer and foreign section whose text it paints onto. A decoration or text outside any
 * section, and a decoration over text of its own section, give none.
 */
export const overpaintsOf = <T extends PaintedBox>(decorations: readonly T[], texts: readonly PaintedBox[]) =>
  decorations.flatMap((decoration) => {
    if (!decoration.section) return [];

    const bySection = new Map<string, { section: Section; texts: PaintedBox[] }>();

    for (const text of texts) {
      if (!text.section || text.section.key === decoration.section.key || !overlaps(decoration.box, text.box)) continue;

      const known = bySection.get(text.section.key) ?? { section: text.section, texts: [] };
      known.texts.push(text);
      bySection.set(text.section.key, known);
    }

    return [...bySection.values()].map(({ section, texts: covered }) => ({
      decoration,
      label:
        `${decoration.label} (${decoration.section?.label}) über ${covered[0]?.label} (${section.label})` +
        (covered.length > 1 ? ` +${covered.length - 1}` : ''),
    }));
  });
