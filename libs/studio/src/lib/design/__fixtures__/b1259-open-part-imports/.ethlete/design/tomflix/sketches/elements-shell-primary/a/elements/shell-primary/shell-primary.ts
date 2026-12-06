import { definePart, drawing, svgAsset } from '@design-system';
import { avatar, avatarStyles } from '@ethlete/components/design/avatar';
import { iconButton, iconButtonStyles } from '@ethlete/components/design/button';
import { control } from '@ethlete/components/design/control';
import menu from '@assets/shell/menu.svg?raw';
import { navPill } from '@system/components/nav-pill';
import { toolbarCapsule } from '@system/components/toolbar-capsule';
import {
  SHELL_AREAS,
  SHELL_ROOT,
  SHELL_STATES,
  bodyPlaceholder,
  currentAttr,
  phoneShell,
  shellFrame,
  tomflixLogo,
  toolbarPlaceholder,
  type ShellPrimary,
  type ShellPrimaryOptions,
  type ShellState,
} from '@shared/shell';

type Props = ShellState & { menu: 'closed' | 'open' };

const hamburger = (open: boolean) =>
  control(
    iconButton({
      icon: svgAsset(menu, { size: 22 }),
      ariaLabel: open ? 'Navigation schließen' : 'Navigation öffnen',
      pressed: open,
      variant: 'transparent',
    }),
    'shell-menu',
  );

const inlineNav = (options: ShellPrimaryOptions) =>
  `<nav aria-label="Bereiche" class="flex min-w-0 flex-1 items-center gap-1 py-1.5">${SHELL_AREAS.filter(
    (area) => area.key !== 'konto',
  )
    .map((area) => navPill({ href: area.href, label: area.label, active: area.key === options.active }))
    .join('')}</nav>${control(
    `<a href="/konto" aria-label="Konto von Tom" ${currentAttr('konto', options.active)} class="mr-0.5 flex shrink-0">${avatar({ name: 'Tom', size: 'sm' })}</a>`,
    'shell-account',
  )}`;

const desktopShell = (options: ShellPrimaryOptions, open: boolean) => {
  const scroll = options.scroll ?? 'top';
  const header =
    scroll === 'hidden'
      ? ''
      : `<header class="relative flex h-21 shrink-0 items-center justify-center px-8">
      ${scroll === 'top' ? `<div class="absolute top-1/2 left-8 -translate-y-1/2">${tomflixLogo(22)}</div>` : ''}
      ${toolbarCapsule(`${hamburger(open)}${open ? inlineNav(options) : options.toolbar}`, 'w-190')}
    </header>`;

  return `<div class="${SHELL_ROOT} flex-col">
    ${header}
    <main class="flex min-h-0 flex-1 flex-col px-8 ${scroll === 'hidden' ? 'pt-8' : 'pt-6'} pb-8">${options.body}</main>
  </div>`;
};

export const shellPrimary: ShellPrimary = (options) =>
  options.viewport === 'phone' ? phoneShell(options) : desktopShell(options, false);

export default definePart({
  note: 'Keeps the old catalog shell: logo top-left, the five areas behind a hamburger inside the toolbar capsule on desktop, five bottom tabs on phone.',
  styles: `${avatarStyles}\n${iconButtonStyles}`,
  states: {
    'desktop-katalog': { ...SHELL_STATES['desktop-katalog'], menu: 'closed' },
    'desktop-wunschliste': { ...SHELL_STATES['desktop-wunschliste'], menu: 'open' },
    'desktop-hidden': { ...SHELL_STATES['desktop-hidden'], menu: 'closed' },
    'phone-katalog': { ...SHELL_STATES['phone-katalog'], menu: 'closed' },
    'phone-wunschliste': { ...SHELL_STATES['phone-wunschliste'], menu: 'closed' },
    'phone-scrolled': { ...SHELL_STATES['phone-scrolled'], menu: 'closed' },
  },
  describe: {
    'desktop-katalog':
      'Desktop on Katalog with the menu closed: the logo sits top-left and the hamburger leads the toolbar capsule; nothing in the chrome shows the active area.',
    'desktop-wunschliste':
      'Desktop on Wunschliste with the menu open: the capsule swaps the page toolbar for the four areas and the account avatar, Wunschliste in accent.',
    'desktop-hidden':
      'Desktop while scrolling down: the logo and the capsule have slid away and the page takes the full window.',
    'phone-katalog': 'Phone on Katalog: logo above the toolbar capsule, five bottom tabs with Katalog in accent.',
    'phone-wunschliste': 'Phone on Wunschliste: the same chrome with the Wunschliste tab in accent.',
    'phone-scrolled':
      'Phone past the top of a page: the logo has faded out, the toolbar capsule and the five tabs stay.',
  },
  controls: {
    'shell-home': { kind: 'button', input: ['pointer', 'keyboard'] },
    'shell-menu': { kind: 'button', input: ['pointer', 'keyboard'] },
    'nav-tab': { kind: 'row', input: ['pointer', 'keyboard'] },
    'nav-pill': { kind: 'row', input: ['pointer', 'keyboard'] },
    'shell-account': { kind: 'button', input: ['pointer', 'keyboard'] },
  },
  render: (props: Props) => {
    const options = {
      ...props,
      toolbar: toolbarPlaceholder,
      body: bodyPlaceholder,
    };
    const markup = props.viewport === 'phone' ? phoneShell(options) : desktopShell(options, props.menu === 'open');

    return drawing({ body: shellFrame(props.viewport, markup) });
  },
});
