// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type { FloatingAnchor, PageArea, PageSection, PageSide } from './studio-bridge';

const FLOW_AREAS: readonly Exclude<PageArea, 'floating'>[] = ['top', 'side', 'main', 'bottom'];

export const ANCHOR_CLASSES: Record<FloatingAnchor, string> = {
  'top-start': 'top-4 start-4',
  'top-center': 'top-4 left-1/2 -translate-x-1/2',
  'top-end': 'top-4 end-4',
  'bottom-start': 'bottom-4 start-4',
  'bottom-center': 'bottom-4 left-1/2 -translate-x-1/2',
  'bottom-end': 'bottom-4 end-4',
};

const FLOATING_OFFSET = '1rem';

/** The height a page keeps free at its top and bottom edge for the floating groups anchored there. */
export const floatingReserveOf = (
  groups: readonly { anchor: FloatingAnchor; height: number }[],
): { top: number; bottom: number } => ({
  top: Math.max(0, ...groups.filter((group) => group.anchor.startsWith('top')).map((group) => group.height)),
  bottom: Math.max(0, ...groups.filter((group) => group.anchor.startsWith('bottom')).map((group) => group.height)),
});

/** The padding that keeps resting page content clear of the floating groups: their offset, height and one section gap. */
export const floatingPaddingOf = (reserve: { top: number; bottom: number }): Record<string, string> => ({
  ...(reserve.top > 0 ? { 'padding-top': `calc(${FLOATING_OFFSET} + ${reserve.top}px + var(--space-4, 1rem))` } : {}),
  ...(reserve.bottom > 0
    ? { 'padding-bottom': `calc(${FLOATING_OFFSET} + ${reserve.bottom}px + var(--space-4, 1rem))` }
    : {}),
});

/** The grid of a page's flow areas: side next to main on a wide frame, a bar between top and main on a narrow one. */
export const pageGridOf = (side: PageSide | null, narrow: boolean): Record<string, string> => {
  if (!side || narrow) {
    return {
      'grid-template-columns': 'minmax(0, 1fr)',
      'grid-template-rows': 'auto auto 1fr auto',
      'grid-template-areas': '"top" "side" "main" "bottom"',
    };
  }
  const start = side.edge === 'start';

  return {
    'grid-template-columns': start ? `${side.width} minmax(0, 1fr)` : `minmax(0, 1fr) ${side.width}`,
    'grid-template-rows': 'auto 1fr auto',
    'grid-template-areas': start ? '"top top" "side main" "bottom bottom"' : '"top top" "main side" "bottom bottom"',
  };
};

/** The sections of a page grouped by layout area in render order: top, side, main, bottom, then one group per floating anchor. */
export const pageAreasOf = <T extends { area?: PageSection['area']; anchor?: FloatingAnchor }>(
  sections: readonly T[],
): { key: string; area: PageArea; anchor: FloatingAnchor | null; sections: T[] }[] => {
  const flow = FLOW_AREAS.map((area) => ({
    key: area,
    area,
    anchor: null,
    sections: sections.filter((section) => (section.area ?? 'main') === area),
  }));
  const anchors = [
    ...new Set(sections.flatMap((section) => (section.area === 'floating' ? [section.anchor ?? 'bottom-center'] : []))),
  ];
  const floating = anchors.map((anchor) => ({
    key: `floating:${anchor}`,
    area: 'floating' as const,
    anchor,
    sections: sections.filter(
      (section) => section.area === 'floating' && (section.anchor ?? 'bottom-center') === anchor,
    ),
  }));

  return [...flow, ...floating].filter((group) => group.sections.length > 0);
};
