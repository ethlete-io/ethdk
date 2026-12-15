import { Component, input } from '@angular/core';
import { Logo } from './base/foundations/logo/direction.component';
import { NavItem } from './base/components/nav-item/direction.component';

export type AppHeaderSection = 'entdecken' | 'bibliothek' | 'suche';

/** Kopfzeile der App: Logo links, Hauptnavigation rechts (ab 900px). */
@Component({
  selector: 'et-hoerbar-app-header',
  template: `
    <header class="flex items-center gap-6 px-[var(--page-x)] py-5">
      <a class="mr-auto no-underline" href="/" aria-label="Hörbar, Startseite"><et-logo class="text-[24px]" /></a>
      <nav class="nav hidden gap-6 text-[15px] font-bold" aria-label="Hauptnavigation">
        @for (item of ITEMS; track item.key) {
          <et-hoerbar-nav-item [label]="item.label" [href]="item.href" [active]="active() === item.key" />
        }
      </nav>
    </header>
  `,
  imports: [Logo, NavItem],
  styles: `
    :host {
      --page-x: 20px;
      display: block;
      container-type: inline-size;
      color: var(--et-surface-text);
    }
    @container (min-width: 900px) {
      :host {
        --page-x: 64px;
      }
      .nav {
        display: flex;
      }
    }
  `,
})
export class AppHeader {
  /** Der Bereich, in dem die Seite liegt. */
  public active = input<AppHeaderSection>('entdecken');

  protected readonly ITEMS: { key: AppHeaderSection; label: string; href: string }[] = [
    { key: 'entdecken', label: 'Entdecken', href: '/' },
    { key: 'bibliothek', label: 'Bibliothek', href: '/bibliothek' },
    { key: 'suche', label: 'Suche', href: '/suche' },
  ];
}

export const switches = {} as const;

@Component({
  selector: 'et-variant-hoerbar-components-app-header-a',
  template: `<et-hoerbar-app-header />`,
  imports: [AppHeader],
  styles: `
    :host {
      display: block;
      background: var(--et-surface-background);
    }
  `,
})
export default class DirectionComponent {}
