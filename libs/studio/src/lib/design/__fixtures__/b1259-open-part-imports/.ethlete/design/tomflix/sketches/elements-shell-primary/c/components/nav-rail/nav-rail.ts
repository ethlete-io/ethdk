import { definePart, drawing } from '@design-system';

export type NavRailOptions = { top: string; items: string; foot: string };

export const navRail = ({ top, items, foot }: NavRailOptions) =>
  `<aside class="tf-nav-rail flex w-24 shrink-0 flex-col items-center border-r border-(--et-surface-border) bg-(--et-surface-next-background) pt-7 pb-5">
    ${top}
    <nav aria-label="Bereiche" class="mt-9 flex flex-1 flex-col items-center gap-2.5">
      ${items}
      <div class="mt-auto">${foot}</div>
    </nav>
  </aside>`;

export default definePart({
  note: 'The desktop side rail: a raised column with a top slot, the area items and a foot slot.',
  states: {
    empty: {},
  },
  describe: {
    empty: 'The rail at full desktop height with its slots empty.',
  },
  render: () => drawing({ body: `<div class="flex h-225">${navRail({ top: '', items: '', foot: '' })}</div>` }),
});
