import { definePart, drawing } from '@design-system';

export type TopBarOptions = { start: string; nav: string; end: string };

export const topBar = ({ start, nav, end }: TopBarOptions) =>
  `<header class="tf-top-bar grid h-16 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-(--et-surface-border) bg-(--et-surface-next-background) px-8">
    <div class="flex">${start}</div>
    <nav aria-label="Bereiche" class="flex items-center gap-1 rounded-full bg-(--et-surface-tint)/6 p-1.25">${nav}</nav>
    <div class="flex justify-end">${end}</div>
  </header>`;

export default definePart({
  note: 'The slim desktop top bar: a start slot, a tinted track for the area links, an end slot.',
  states: {
    empty: {},
  },
  describe: {
    empty: 'The bar at desktop width with its slots and the track empty.',
  },
  render: () =>
    drawing({
      body: `<div class="w-360">${topBar({ start: '', nav: '<span class="block h-9 w-100"></span>', end: '' })}</div>`,
    }),
});
