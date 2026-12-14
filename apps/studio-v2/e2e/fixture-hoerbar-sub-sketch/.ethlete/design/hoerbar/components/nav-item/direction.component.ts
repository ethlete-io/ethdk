import { Component, input } from '@angular/core';

/** Ein Punkt der Hauptnavigation: gedämpft, der aktive Bereich in Bernstein. */
@Component({
  selector: 'et-hoerbar-nav-item',
  template: `
    <a
      [href]="href()"
      [class.text-tone-text]="active()"
      [class.text-surface-text-muted]="!active()"
      [attr.aria-current]="active() ? 'page' : null"
      class="no-underline block max-w-full truncate rounded-sm font-sans text-[16px] font-semibold hover:text-surface-text focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-tone-fill"
      >{{ label() }}</a
    >
  `,
  styles: `
    :host {
      display: inline-block;
      max-width: 100%;
    }
  `,
})
export class NavItem {
  readonly label = input('Entdecken');
  readonly href = input('#');
  readonly active = input(false);
}

@Component({
  selector: 'et-hoerbar-nav-item-board',
  template: `
    <div class="bg-surface-background p-5">
      <et-hoerbar-nav-item [active]="active()" />
    </div>
  `,
  imports: [NavItem],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
  `,
})
export default class DirectionComponent {
  readonly active = input(false);
}

export const switches = { active: [false, true] } as const;

export const consumerAction = 'Wechselt in den Bereich; die App setzt den Link.';
