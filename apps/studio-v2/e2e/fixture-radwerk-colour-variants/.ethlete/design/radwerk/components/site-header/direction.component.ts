import { Component, input } from '@angular/core';
import { LogoMark } from '@design/foundations/logo';
import { NavItem } from '@design/components/nav-item';

/** Kopfzeile der Werkstatt-App: Logo und die zwei Seiten, die aktive Seite unterstrichen. */
@Component({
  selector: 'et-radwerk-site-header',
  template: `
    <header class="bar border-b">
      <div class="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4">
        <a href="/" aria-label="Radwerk Startseite"><et-logo-mark [size]="22" /></a>
        <nav class="flex gap-6 text-[15px] font-semibold" aria-label="Hauptnavigation">
          @for (l of links; track l.key) {
            <et-radwerk-nav-item [href]="l.href" [label]="l.label" [current]="active() === l.key" />
          }
        </nav>
      </div>
    </header>
  `,
  imports: [LogoMark, NavItem],
  styles: `
    :host {
      display: block;
      font-family: var(--et-font-family);
    }
    .bar {
      background: var(--et-surface-background);
      color: var(--et-surface-text);
      border-color: var(--et-surface-border);
    }
  `,
})
export class SiteHeader {
  /** Welche Seite gerade offen ist. */
  active = input<'termin-buchen' | 'auftraege'>('auftraege');

  links = [
    { key: 'termin-buchen', href: '/termin-buchen', label: 'Termin buchen' },
    { key: 'auftraege', href: '/auftraege', label: 'Aufträge' },
  ] as const;
}

@Component({
  selector: 'et-radwerk-site-header-board',
  template: `<et-radwerk-site-header [active]="active()" />`,
  imports: [SiteHeader],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    :is(a, button, summary, [tabindex]:not([tabindex='-1'])):not([class^='et-'], [class*=' et-']):hover {
      filter: brightness(0.92);
    }
    :is(a, button, summary, [tabindex]:not([tabindex='-1'])):not([class^='et-'], [class*=' et-']):focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 2px;
    }
  `,
})
export default class DirectionComponent {
  active = input<'termin-buchen' | 'auftraege'>('auftraege');
}

export const switches = { active: ['auftraege', 'termin-buchen'] } as const;
