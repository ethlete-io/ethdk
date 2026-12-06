import { definePart, drawing } from '@design-system';

export const pageSlot = () =>
  `<div class="tf-page-slot flex h-full min-h-40 w-full items-center justify-center rounded-[16px] border border-dashed border-(--et-surface-border) bg-(--et-surface-tint)/24 text-[13px] text-(--et-surface-text-subtle)">Seiteninhalt</div>`;

export default definePart({
  note: 'The empty slot a shell drawing shows where the page puts its content.',
  states: {
    empty: {},
  },
  describe: {
    empty: 'A dashed outline with the label Seiteninhalt.',
  },
  render: () => drawing({ body: pageSlot() }),
});
