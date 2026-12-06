import { definePart, drawing } from '@design-system';
import { control } from '@ethlete/components/design/control';

export type NavPillOptions = { href: string; label: string; active: boolean };

export const navPill = ({ href, label, active }: NavPillOptions) =>
  control(
    `<a href="${href}" ${active ? 'aria-current="page"' : ''} class="tf-nav-pill rounded-full px-4 py-2 text-[14px] leading-5 whitespace-nowrap no-underline ${
      active ? 'bg-(--et-surface-tint)/14 font-semibold text-(--et-tone-text-rest)' : 'text-(--et-surface-text-muted)'
    }">${label}</a>`,
    'nav-pill',
  );

type Props = { active: boolean };

export default definePart<Props>({
  note: 'One area link of the desktop navigation: a text pill, the current area tinted and in accent.',
  states: {
    active: { active: true },
    inactive: { active: false },
  },
  describe: {
    active: 'The current area: tinted pill, accent semibold label.',
    inactive: 'Another area: muted label without a pill.',
  },
  controls: {
    'nav-pill': { kind: 'row', input: ['pointer', 'keyboard'] },
  },
  render: ({ active }) =>
    drawing({ body: `<div class="flex">${navPill({ href: '/', label: 'Katalog', active })}</div>` }),
});
