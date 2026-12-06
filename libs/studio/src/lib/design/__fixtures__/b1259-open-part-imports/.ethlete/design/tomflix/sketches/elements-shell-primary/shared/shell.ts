import { svgAsset } from '@design-system';
import { control } from '@ethlete/components/design/control';
import { iconMarkup } from '@ethlete/components/design/icon';
import { SDK_ICONS } from '@ethlete/components/design/icon-set';
import heart from '@assets/shell/heart.svg?raw';
import logo from '@assets/shell/tomflix-logo.svg?raw';
import user from '@assets/shell/user.svg?raw';
import { navTab } from '@system/components/nav-tab';
import { navTabBar } from '@system/components/nav-tab-bar';
import { pageSlot } from '@system/components/page-slot';
import { toolbarCapsule } from '@system/components/toolbar-capsule';

export type ShellArea = 'katalog' | 'neuheiten' | 'wunschliste' | 'rangliste' | 'konto';

export type ShellViewport = 'desktop' | 'phone';

export type ShellScroll = 'top' | 'scrolled' | 'hidden';

/** `toolbar` is the page's controls inside the shell's toolbar capsule, `body` the page content; `scroll` defaults to `top`. */
export type ShellPrimaryOptions = {
  active: ShellArea;
  toolbar: string;
  body: string;
  viewport: ShellViewport;
  scroll?: ShellScroll;
};

export type ShellPrimary = (options: ShellPrimaryOptions) => string;

export type ShellAreaItem = { key: ShellArea; label: string; href: string };

export const SHELL_AREAS: readonly ShellAreaItem[] = [
  { key: 'katalog', label: 'Katalog', href: '/' },
  { key: 'neuheiten', label: 'Neuheiten', href: '/neuheiten' },
  { key: 'wunschliste', label: 'Wunschliste', href: '/wunschliste' },
  { key: 'rangliste', label: 'Rangliste', href: '/rangliste' },
  { key: 'konto', label: 'Konto', href: '/konto' },
];

const sdkIcon = (name: string) => {
  const icon = SDK_ICONS.find((candidate) => candidate.name === name);

  if (!icon) throw new Error(`shell: SDK icon ${name} is missing`);

  return iconMarkup(icon, 'block size-full');
};

const ICONS: Record<ShellArea, () => string> = {
  katalog: () => sdkIcon('et-grid-2x2'),
  neuheiten: () => sdkIcon('et-calendar'),
  wunschliste: () => svgAsset(heart, { size: '100%', class: 'block' }),
  rangliste: () => sdkIcon('et-trophy'),
  konto: () => svgAsset(user, { size: '100%', class: 'block' }),
};

export const areaIcon = (area: ShellArea, size: number) =>
  `<span class="inline-block shrink-0" style="width:${size}px;height:${size}px">${ICONS[area]()}</span>`;

export const currentAttr = (area: ShellArea, active: ShellArea) => (area === active ? 'aria-current="page"' : '');

export const tomflixLogo = (height: number) =>
  control(
    `<a href="/" aria-label="Tomflix Startseite" class="flex shrink-0 items-center text-(--et-tone-text-rest)">${svgAsset(
      logo,
      {
        size: height,
        attrs: { width: String(Math.round((height * 370) / 100)), height: String(height) },
      },
    )}</a>`,
    'shell-home',
  );

const bottomTabs = (active: ShellArea) =>
  navTabBar(
    SHELL_AREAS.map((area) =>
      navTab({ href: area.href, label: area.label, icon: ICONS[area.key](), active: area.key === active }),
    ).join(''),
  );

export const toolbarPlaceholder = `<div class="h-9 min-w-0 flex-1"></div>`;

export const bodyPlaceholder = pageSlot();

export const SHELL_ROOT = 'shell-primary flex size-full text-(--et-surface-text)';

export const phoneShell = ({ active, toolbar, body, scroll = 'top' }: ShellPrimaryOptions) =>
  `<div class="${SHELL_ROOT} flex-col">
    ${
      scroll === 'hidden'
        ? ''
        : `<header class="flex shrink-0 flex-col gap-3 px-4 pt-3.5">${scroll === 'top' ? tomflixLogo(18) : ''}${toolbarCapsule(toolbar, 'w-full')}</header>`
    }
    <main class="flex min-h-0 flex-1 flex-col px-4 py-4">${body}</main>
    ${bottomTabs(active)}
  </div>`;

const FRAMES: Record<ShellViewport, string> = {
  desktop: 'h-225 w-360',
  phone: 'h-211 w-97.5',
};

export const shellFrame = (viewport: ShellViewport, markup: string) =>
  `<div class="${FRAMES[viewport]}">${markup}</div>`;

export type ShellState = { active: ShellArea; viewport: ShellViewport; scroll: ShellScroll };

export const SHELL_STATES = {
  'desktop-katalog': { active: 'katalog', viewport: 'desktop', scroll: 'top' },
  'desktop-wunschliste': { active: 'wunschliste', viewport: 'desktop', scroll: 'top' },
  'desktop-hidden': { active: 'katalog', viewport: 'desktop', scroll: 'hidden' },
  'phone-katalog': { active: 'katalog', viewport: 'phone', scroll: 'top' },
  'phone-wunschliste': { active: 'wunschliste', viewport: 'phone', scroll: 'top' },
  'phone-scrolled': { active: 'katalog', viewport: 'phone', scroll: 'scrolled' },
} satisfies Record<string, ShellState>;
