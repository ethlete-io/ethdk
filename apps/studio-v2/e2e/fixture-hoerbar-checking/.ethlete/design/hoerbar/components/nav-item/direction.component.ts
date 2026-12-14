import { booleanAttribute, Component, input } from '@angular/core';

/** Ein Eintrag der Hauptnavigation: gedämpft, der aktive Bereich in voller Textfarbe. */
@Component({
  selector: 'et-hoerbar-nav-item',
  template: `
    <a
      [class.text-surface-text]="active()"
      [class.text-surface-text-muted]="!active()"
      [href]="href()"
      [attr.aria-current]="active() ? 'page' : null"
      class="no-underline text-[15px] font-bold rounded-sm hover:text-surface-text focus-visible:text-surface-text"
      >{{ label() }}</a
    >
  `,
  styles: `
    :host {
      display: inline-block;
    }
  `,
})
export class NavItem {
  public label = input<string>('Entdecken');
  public href = input<string>('/');
  /** Liegt die Seite in diesem Bereich? */
  public active = input(false, { transform: booleanAttribute });
}

export const switches = {} as const;

@Component({
  selector: 'et-hoerbar-nav-item-board',
  template: `
    <et-hoerbar-nav-item label="Bibliothek" href="/bibliothek" />
    <et-hoerbar-nav-item label="Entdecken" href="/" active />
    <et-hoerbar-nav-item label="Suche" href="/suche" />
  `,
  imports: [NavItem],
  host: { class: 'bg-surface-background' },
  styles: `
    :host {
      display: flex;
      gap: 24px;
      padding: 20px;
    }
  `,
})
export default class DirectionComponent {}
