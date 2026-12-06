import { definePart, drawing } from '@design-system';
import { avatar, avatarStyles } from '@ethlete/components/design/avatar';
import { control } from '@ethlete/components/design/control';
import { navPill } from '@system/components/nav-pill';
import { toolbarCapsule } from '@system/components/toolbar-capsule';
import { topBar } from '@system/components/top-bar';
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

const topNav = (options: ShellPrimaryOptions) =>
  SHELL_AREAS.filter((area) => area.key !== 'konto')
    .map((area) => navPill({ href: area.href, label: area.label, active: area.key === options.active }))
    .join('');

const account = (options: ShellPrimaryOptions) =>
  control(
    `<a href="/konto" aria-label="Konto von Tom" ${currentAttr('konto', options.active)} class="flex shrink-0">${avatar({ name: 'Tom', size: 'sm' })}</a>`,
    'shell-account',
  );

const desktopShell = (options: ShellPrimaryOptions) => {
  const header =
    options.scroll === 'hidden'
      ? ''
      : `${topBar({ start: tomflixLogo(20), nav: topNav(options), end: account(options) })}
    <div class="flex shrink-0 justify-center px-8 pt-6">${toolbarCapsule(options.toolbar, 'w-190')}</div>`;

  return `<div class="${SHELL_ROOT} flex-col">
    ${header}
    <main class="flex min-h-0 flex-1 flex-col px-8 ${options.scroll === 'hidden' ? 'pt-8' : 'pt-6'} pb-8">${options.body}</main>
  </div>`;
};

export const shellPrimary: ShellPrimary = (options) =>
  options.viewport === 'phone' ? phoneShell(options) : desktopShell(options);

export default definePart({
  note: 'A slim desktop top bar with the logo, the areas inline and the account avatar, the page toolbar centred below; five bottom tabs on phone.',
  styles: avatarStyles,
  states: SHELL_STATES,
  describe: {
    'desktop-katalog':
      'Desktop on Katalog: a 64px top bar holds the logo, the four areas in a pill group and the avatar for Konto; the toolbar capsule sits centred below it.',
    'desktop-wunschliste': 'Desktop on Wunschliste: the same bar with Wunschliste marked in accent on its pill.',
    'desktop-hidden':
      'Desktop while scrolling down: the top bar and the capsule slide away together and the page takes the full window.',
    'phone-katalog': 'Phone on Katalog: logo above the toolbar capsule, five bottom tabs with Katalog in accent.',
    'phone-wunschliste': 'Phone on Wunschliste: the same chrome with the Wunschliste tab in accent.',
    'phone-scrolled':
      'Phone past the top of a page: the logo has faded out, the toolbar capsule and the five tabs stay.',
  },
  controls: {
    'shell-home': { kind: 'button', input: ['pointer', 'keyboard'] },
    'nav-tab': { kind: 'row', input: ['pointer', 'keyboard'] },
    'nav-pill': { kind: 'row', input: ['pointer', 'keyboard'] },
    'shell-account': { kind: 'button', input: ['pointer', 'keyboard'] },
  },
  render: (props: ShellState) =>
    drawing({
      body: shellFrame(props.viewport, shellPrimary({ ...props, toolbar: toolbarPlaceholder, body: bodyPlaceholder })),
    }),
});
