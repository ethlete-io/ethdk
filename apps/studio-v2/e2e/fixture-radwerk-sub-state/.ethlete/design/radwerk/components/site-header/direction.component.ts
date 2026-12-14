import { Component, input } from '@angular/core';
import { LogoMark } from '@design/foundations/logo';

type Seite = 'termin-buchen' | 'auftraege';

@Component({
  selector: 'et-radwerk-site-header',
  template: `
    <header
      class="flex items-center justify-between gap-4 border-b border-surface-border bg-surface-next-background px-5 py-4 text-surface-text @[900px]:px-12"
    >
      <a href="/termin-buchen" aria-label="Radwerk Startseite"><et-logo-mark [size]="18" /></a>
      <nav class="flex gap-6 text-[15px]" aria-label="Hauptnavigation">
        <a
          [class.font-semibold]="active() === 'termin-buchen'"
          [class.text-tone-text]="active() === 'termin-buchen'"
          [class.text-surface-text-muted]="active() !== 'termin-buchen'"
          [attr.aria-current]="active() === 'termin-buchen' ? 'page' : null"
          href="/termin-buchen"
          >Termin buchen</a
        >
        <a
          [class.font-semibold]="active() === 'auftraege'"
          [class.text-tone-text]="active() === 'auftraege'"
          [class.text-surface-text-muted]="active() !== 'auftraege'"
          [attr.aria-current]="active() === 'auftraege' ? 'page' : null"
          href="/auftraege"
          >Aufträge</a
        >
      </nav>
    </header>
  `,
  imports: [LogoMark],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      font-family: var(--et-font-family), sans-serif;
    }
  `,
})
export class SiteHeader {
  /** Die Seite, auf der man gerade ist. */
  readonly active = input<Seite>('termin-buchen');
}

export const switches = { active: ['termin-buchen', 'auftraege'] } as const;

@Component({
  selector: 'et-radwerk-site-header-board',
  template: `<et-radwerk-site-header [active]="active()" />`,
  imports: [SiteHeader],
})
export default class DirectionComponent {
  readonly active = input<Seite>('termin-buchen');
}
