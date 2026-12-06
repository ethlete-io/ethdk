import { definePart, drawing } from '@design-system';

export const toolbarCapsule = (content: string, width: string) =>
  `<div class="tf-toolbar-capsule flex h-13 min-w-0 items-center gap-1 rounded-full border border-(--et-surface-border) bg-(--et-surface-next-background) px-1.5 ${width}">${content}</div>`;

type Props = { width: string };

export default definePart<Props>({
  note: 'The rounded capsule that holds the page toolbar in the shell.',
  states: {
    empty: { width: 'w-190' },
  },
  describe: {
    empty: 'The capsule at desktop width with an empty toolbar slot.',
  },
  render: ({ width }) => drawing({ body: toolbarCapsule('<div class="h-9 min-w-0 flex-1"></div>', width) }),
});
