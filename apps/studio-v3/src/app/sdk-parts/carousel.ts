export const CAROUSEL_PART = {
  component: 'CarouselComponent',
  shape: 'template',
  host: 'et-carousel',
  attrs: {},
  imports: 'CAROUSEL_IMPORTS',
  inputs: {
    itemSize: { about: { full: 'one slide fills the width, a stage', auto: 'slides keep their own width' } },
  },
  vars: [],
  slide: 'etCarouselSlide',
  headless: {
    host: { tag: 'div', directive: 'etCarousel' },
    component: 'CarouselDirective',
    imports: ['CAROUSEL_IMPORTS', 'SCROLLABLE_IMPORTS', 'SCROLLABLE_DRAG_IMPORTS'],
    roles: {
      track: {
        tag: 'et-scrollable',
        attrs: { etScrollableSnap: '', etScrollableDrag: '', renderMasks: 'false', scrollMode: 'element' },
        inputs: ['itemSize'],
        place: 'host',
        each: { tag: 'div', directive: 'etCarouselItem' },
        required: true,
        about: 'the sliding track; each child is one slide',
      },
      previous: { tag: 'button', directive: 'etCarouselPrevious', place: 'anywhere', about: 'goes one slide back' },
      next: { tag: 'button', directive: 'etCarouselNext', place: 'anywhere', about: 'goes one slide on' },
    },
  },
} as const;
