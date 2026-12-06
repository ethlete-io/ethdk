import { definePart, drawing } from '@design-system';
import { control } from '@ethlete/components/design/control';
import { iconMarkup } from '@ethlete/components/design/icon';
import { SDK_ICONS } from '@ethlete/components/design/icon-set';

export type NavRailItemOptions = { href: string; label: string; icon: string; active: boolean };

export const navRailItem = ({ href, label, icon, active }: NavRailItemOptions) =>
  control(
    `<a href="${href}" ${active ? 'aria-current="page"' : ''} class="tf-nav-rail-item flex w-20 flex-col items-center gap-1 py-1.5 text-[12px] leading-4 no-underline ${
      active ? 'font-semibold text-(--et-tone-text-rest)' : 'text-(--et-surface-text-muted)'
    }"><span class="flex h-8 w-13 items-center justify-center rounded-full ${
      active ? 'bg-(--et-tone-fill-rest)/16' : ''
    }"><span class="inline-block size-5.5 shrink-0">${icon}</span></span><span class="whitespace-nowrap">${label}</span></a>`,
    'nav-rail-item',
  );

const gridIcon = () => {
  const icon = SDK_ICONS.find((candidate) => candidate.name === 'et-grid-2x2');

  if (!icon) throw new Error('nav-rail-item: SDK icon et-grid-2x2 is missing');

  return iconMarkup(icon, 'block size-full');
};

type Props = { active: boolean };

export default definePart<Props>({
  note: 'One area of the desktop side rail: icon in a pill over its label, the current area tinted and in accent.',
  states: {
    active: { active: true },
    inactive: { active: false },
  },
  describe: {
    active: 'The current area: tinted icon pill, accent semibold label.',
    inactive: 'Another area: muted icon and label.',
  },
  controls: {
    'nav-rail-item': { kind: 'row', input: ['pointer', 'keyboard'] },
  },
  render: ({ active }) =>
    drawing({
      body: `<div class="flex">${navRailItem({ href: '/', label: 'Katalog', icon: gridIcon(), active })}</div>`,
    }),
});
