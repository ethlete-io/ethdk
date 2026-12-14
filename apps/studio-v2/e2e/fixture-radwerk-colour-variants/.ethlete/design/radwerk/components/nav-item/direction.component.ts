import { Component, input } from '@angular/core';

/** Ein Link der Hauptnavigation; die offene Seite ist unterstrichen. */
@Component({
  selector: 'et-radwerk-nav-item',
  template: `
    <a
      [href]="href()"
      [attr.aria-current]="current() ? 'page' : null"
      [class]="current() ? 'underline decoration-2 underline-offset-8' : 'muted'"
      class="text-[15px] font-semibold"
      >{{ label() }}</a
    >
  `,
  styles: `
    :host {
      display: inline-block;
      font-family: var(--et-font-family);
      color: var(--et-surface-text);
    }
    .muted {
      color: var(--et-surface-text-muted);
    }
  `,
})
export class NavItem {
  /** Ziel des Links. */
  href = input('/auftraege');
  /** Sichtbarer Text. */
  label = input('Aufträge');
  /** Ist das die offene Seite? */
  current = input(false);
}

@Component({
  selector: 'et-radwerk-nav-item-board',
  template: `
    <div class="flex gap-6 p-5 text-[15px] font-semibold">
      <et-radwerk-nav-item [current]="current()" href="/auftraege" label="Aufträge" />
    </div>
  `,
  imports: [NavItem],
  styles: `
    :host {
      display: block;
      background: var(--et-surface-background);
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
  current = input(true);
}

export const switches = { current: [true, false] } as const;
