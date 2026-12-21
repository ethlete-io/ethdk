export const SCROLLABLE_PART = {
  component: 'ScrollableComponent',
  shape: 'items',
  host: 'et-scrollable',
  attrs: {
    etScrollableButtons: '',
    etScrollableSnap: '',
    etScrollableDrag: '',
    scrollableClass: 'gap-[var(--track-gap,var(--space-3,1.6rem))] px-(--track-inset) scroll-px-(--track-inset)',
  },
  imports: ['SCROLLABLE_IMPORTS', 'SCROLLABLE_NAVIGATION_IMPORTS', 'SCROLLABLE_DRAG_IMPORTS'],
  inputs: {
    itemSize: {
      about: {
        auto: 'each card keeps its own width',
        half: 'two cards fill the width',
        third: 'three cards fill the width',
        quarter: 'four cards fill the width',
      },
    },
  },
  vars: [],
} as const;
