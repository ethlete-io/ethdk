import { definePart, drawing } from '@design-system';

export const navTabBar = (items: string) =>
  `<nav aria-label="Bereiche" class="tf-nav-tab-bar grid shrink-0 grid-cols-5 border-t border-(--et-surface-border) bg-(--et-surface-background) pt-2 pb-2.5">${items}</nav>`;

export default definePart({
  note: 'The phone bottom bar that holds the five area tabs.',
  states: {
    empty: {},
  },
  describe: {
    empty: 'The bar at phone width with its tab slot empty.',
  },
  render: () => drawing({ body: `<div class="w-97.5">${navTabBar('<div class="col-span-5 h-11"></div>')}</div>` }),
});
