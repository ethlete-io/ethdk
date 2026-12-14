import { Component, input } from '@angular/core';
import { NavItem } from '@design/components/nav-item';
import { LogoMark } from '@design/foundations/logo';

export type MainNavigationItem = 'start' | 'entdecken' | 'bibliothek';

@Component({
  selector: 'et-hoerbar-main-navigation',
  template: `
    <header class="block border-b border-[var(--line)] bg-surface-background text-surface-text">
      <div
        class="mx-auto flex max-w-[1280px] flex-col gap-3 px-4 pt-4 @3xl:flex-row @3xl:items-center @3xl:gap-12 @3xl:px-10 @3xl:py-4"
      >
        <a class="self-start" href="/" aria-label="Hörbar Startseite"><et-logo-mark size="md" /></a>
        <nav class="-mx-3 flex gap-1" aria-label="Hauptnavigation">
          @for (item of items; track item.key) {
            <et-hoerbar-nav-item [label]="item.label" [href]="item.href" [active]="active() === item.key" />
          }
        </nav>
      </div>
    </header>
  `,
  imports: [LogoMark, NavItem],
  styles: `
    :host {
      --line: color-mix(in srgb, var(--et-surface-text) 12%, var(--et-surface-background));
      display: block;
      container-type: inline-size;
      font-family: var(--et-font-family), sans-serif;
    }
    :is(a, button, summary, [tabindex]:not([tabindex='-1'])):not([class^='et-'], [class*=' et-']):hover {
      filter: brightness(1.12);
    }
    :is(a, button, summary, [tabindex]:not([tabindex='-1'])):not([class^='et-'], [class*=' et-']):focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 2px;
    }
  `,
})
export class MainNavigation {
  /** Der aktive Bereich; null auf Unterseiten wie der Folgenseite. */
  active = input<MainNavigationItem | null>(null);

  protected items: { key: MainNavigationItem; label: string; href: string }[] = [
    { key: 'start', label: 'Start', href: '/' },
    { key: 'entdecken', label: 'Entdecken', href: '/entdecken' },
    { key: 'bibliothek', label: 'Bibliothek', href: '/bibliothek' },
  ];
}

@Component({
  selector: 'et-hoerbar-main-navigation-board',
  template: `<et-hoerbar-main-navigation [active]="active()" />`,
  imports: [MainNavigation],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      background: var(--et-surface-background);
    }
  `,
})
export default class DirectionComponent {
  active = input<MainNavigationItem | null>('start');
}

export const switches = { active: ['start', 'entdecken', 'bibliothek', null] } as const;
