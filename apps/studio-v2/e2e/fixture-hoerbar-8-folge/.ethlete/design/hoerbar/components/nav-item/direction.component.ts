import { Component, input } from '@angular/core';

@Component({
  selector: 'et-hoerbar-nav-item',
  template: `
    <a
      [href]="href()"
      [class]="active() ? 'text-surface-text active' : 'text-[var(--muted)]'"
      [attr.aria-current]="active() ? 'page' : null"
      class="relative block px-3 py-3 text-[15px] font-semibold"
      >{{ label() }}</a
    >
  `,
  styles: `
    :host {
      --muted: color-mix(in srgb, var(--et-surface-text) 68%, var(--et-surface-background));
      display: block;
      font-family: var(--et-font-family), sans-serif;
    }
    .active::after {
      content: '';
      position: absolute;
      inset: auto 12px 0;
      height: 3px;
      border-radius: 3px 3px 0 0;
      background: var(--et-tone-fill);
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
export class NavItem {
  label = input('Start');
  href = input('/');
  active = input(false);
}

@Component({
  selector: 'et-hoerbar-nav-item-board',
  template: `<et-hoerbar-nav-item [active]="active()" class="inline-block" label="Entdecken" href="/entdecken" />`,
  imports: [NavItem],
  styles: `
    :host {
      display: block;
      padding: 16px;
      background: var(--et-surface-background);
    }
  `,
})
export default class DirectionComponent {
  active = input(false);
}

export const switches = { active: [false, true] } as const;
