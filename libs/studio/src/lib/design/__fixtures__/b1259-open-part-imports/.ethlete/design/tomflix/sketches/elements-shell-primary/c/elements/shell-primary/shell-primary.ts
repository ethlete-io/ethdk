import { definePart, drawing } from '@design-system';
import { navRail } from '@system/components/nav-rail';
import { navRailItem } from '@system/components/nav-rail-item';
import { toolbarCapsule } from '@system/components/toolbar-capsule';
import {
  SHELL_AREAS,
  SHELL_ROOT,
  SHELL_STATES,
  areaIcon,
  bodyPlaceholder,
  phoneShell,
  shellFrame,
  tomflixLogo,
  toolbarPlaceholder,
  type ShellAreaItem,
  type ShellPrimary,
  type ShellPrimaryOptions,
  type ShellState,
} from '@shared/shell';

const railItem = (area: ShellAreaItem, options: ShellPrimaryOptions) =>
  navRailItem({
    href: area.href,
    label: area.label,
    icon: areaIcon(area.key, 22),
    active: area.key === options.active,
  });

const rail = (options: ShellPrimaryOptions) =>
  navRail({
    top: tomflixLogo(16),
    items: SHELL_AREAS.filter((area) => area.key !== 'konto')
      .map((area) => railItem(area, options))
      .join(''),
    foot: SHELL_AREAS.filter((area) => area.key === 'konto')
      .map((area) => railItem(area, options))
      .join(''),
  });

const desktopShell = (options: ShellPrimaryOptions) =>
  `<div class="${SHELL_ROOT} flex-row">
    ${rail(options)}
    <div class="flex min-w-0 flex-1 flex-col">
      ${
        options.scroll === 'hidden'
          ? ''
          : `<header class="flex h-21 shrink-0 items-center justify-center px-8">${toolbarCapsule(options.toolbar, 'w-190')}</header>`
      }
      <main class="flex min-h-0 flex-1 flex-col px-8 ${options.scroll === 'hidden' ? 'pt-8' : 'pt-6'} pb-8">${options.body}</main>
    </div>
  </div>`;

export const shellPrimary: ShellPrimary = (options) =>
  options.viewport === 'phone' ? phoneShell(options) : desktopShell(options);

export default definePart({
  note: 'A desktop side rail with icon and label per area, Konto pinned to its foot, the toolbar capsule on top of the content; five bottom tabs on phone.',
  states: SHELL_STATES,
  describe: {
    'desktop-katalog':
      'Desktop on Katalog: a 96px rail with the logo, the areas as icon over label and Konto at the foot; the toolbar capsule tops the content column.',
    'desktop-wunschliste': 'Desktop on Wunschliste: the same rail with a tinted pill behind the Wunschliste icon.',
    'desktop-hidden':
      'Desktop while scrolling down: the capsule slides away, the rail stays, so the areas remain one click away.',
    'phone-katalog': 'Phone on Katalog: logo above the toolbar capsule, five bottom tabs with Katalog in accent.',
    'phone-wunschliste': 'Phone on Wunschliste: the same chrome with the Wunschliste tab in accent.',
    'phone-scrolled':
      'Phone past the top of a page: the logo has faded out, the toolbar capsule and the five tabs stay.',
  },
  controls: {
    'shell-home': { kind: 'button', input: ['pointer', 'keyboard'] },
    'nav-tab': { kind: 'row', input: ['pointer', 'keyboard'] },
    'nav-rail-item': { kind: 'row', input: ['pointer', 'keyboard'] },
  },
  render: (props: ShellState) =>
    drawing({
      body: shellFrame(props.viewport, shellPrimary({ ...props, toolbar: toolbarPlaceholder, body: bodyPlaceholder })),
    }),
});
