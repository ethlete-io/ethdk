import { definePart, drawing } from '@design-system';
import { control } from '@ethlete/components/design/control';
import { iconMarkup } from '@ethlete/components/design/icon';
import { SDK_ICONS } from '@ethlete/components/design/icon-set';

export type NavTabOptions = { href: string; label: string; icon: string; active: boolean };

export const navTab = ({ href, label, icon, active }: NavTabOptions) =>
  control(
    `<a href="${href}" ${active ? 'aria-current="page"' : ''} class="tf-nav-tab flex flex-col items-center gap-1 py-0.5 text-[11px] leading-3.5 no-underline ${
      active ? 'font-semibold text-(--et-tone-text-rest)' : 'text-(--et-surface-text-muted)'
    }"><span class="inline-block size-5.5 shrink-0">${icon}</span><span class="whitespace-nowrap">${label}</span></a>`,
    'nav-tab',
  );

const gridIcon = () => {
  const icon = SDK_ICONS.find((candidate) => candidate.name === 'et-grid-2x2');

  if (!icon) throw new Error('nav-tab: SDK icon et-grid-2x2 is missing');

  return iconMarkup(icon, 'block size-full');
};

type Props = { active: boolean };

export default definePart<Props>({
  note: 'One bottom tab of the phone shell: icon over label, the current area in accent.',
  states: {
    active: { active: true },
    inactive: { active: false },
  },
  describe: {
    active: 'The tab of the current area: accent text, semibold label.',
    inactive: 'Another area: muted icon and label.',
  },
  controls: {
    'nav-tab': { kind: 'row', input: ['pointer', 'keyboard'] },
  },
  render: ({ active }) =>
    drawing({
      body: `<div class="flex w-19.5">${navTab({ href: '/', label: 'Katalog', icon: gridIcon(), active })}</div>`,
    }),
});
