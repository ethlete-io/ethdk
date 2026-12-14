import { Component, input } from '@angular/core';
import { CHEVRON_ICON, IconDirective, provideIcons } from '@ethlete/components';
import { LogoMark } from '@design/foundations/logo';
import { NavItem } from '@design/components/nav-item';

export type HeaderSection = 'entdecken' | 'hoerspiele' | 'wissen' | 'liste';

/** Kopfzeile von Hörbar: Logo und Hauptnavigation, oder Logo und Zurück-Link auf Unterseiten. */
@Component({
  selector: 'et-hoerbar-header',
  template: `
    <header class="flex items-center justify-between gap-6 px-5 py-4 font-sans @4xl:px-12">
      <a class="no-underline block h-9" href="#" aria-label="Hörbar – Startseite">
        <et-logo-mark />
      </a>
      @if (back()) {
        <a
          class="no-underline flex items-center gap-2 text-[15px] font-semibold text-surface-text-muted hover:text-surface-text"
          href="#"
        >
          <i class="back h-4 w-4" etIcon="et-chevron"></i>
          Zurück zur Übersicht
        </a>
      } @else {
        <nav class="hidden gap-8 text-[16px] font-semibold @3xl:flex" aria-label="Hauptnavigation">
          @for (item of items; track item.key) {
            <et-hoerbar-nav-item [label]="item.label" [active]="active() === item.key" />
          }
        </nav>
      }
    </header>
  `,
  imports: [IconDirective, LogoMark, NavItem],
  providers: [provideIcons(CHEVRON_ICON)],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    .back {
      transform: rotate(-90deg);
    }
  `,
})
export class Header {
  /** Unterseite: Zurück-Link statt Hauptnavigation. */
  readonly back = input(false);
  /** Aktiver Bereich der Hauptnavigation. */
  readonly active = input<HeaderSection | null>('entdecken');

  protected readonly items: { key: HeaderSection; label: string }[] = [
    { key: 'entdecken', label: 'Entdecken' },
    { key: 'hoerspiele', label: 'Hörspiele' },
    { key: 'wissen', label: 'Wissen' },
    { key: 'liste', label: 'Meine Liste' },
  ];
}

@Component({
  selector: 'et-hoerbar-header-board',
  template: `
    <div class="bg-surface-background text-surface-text">
      <et-hoerbar-header [back]="back()" />
    </div>
  `,
  imports: [Header],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
  `,
})
export default class DirectionComponent {
  readonly back = input(false);
}

export const switches = { back: [false, true] } as const;

export const consumerAction = 'Navigation zwischen Bereichen und zurück verdrahtet die App.';
