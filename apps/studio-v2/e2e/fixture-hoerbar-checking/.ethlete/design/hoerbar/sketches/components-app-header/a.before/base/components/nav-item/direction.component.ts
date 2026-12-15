import { booleanAttribute, Component, input } from '@angular/core';

/** Ein Eintrag der Hauptnavigation: gedämpft, der aktive Bereich in voller Textfarbe. */
@Component({
  selector: 'et-hoerbar-nav-item',
  template: `
    <a
      [href]="href()"
      [class.is-active]="active()"
      [attr.aria-current]="active() ? 'page' : null"
      class="link no-underline text-[15px] font-bold"
      >{{ label() }}</a
    >
  `,
  styles: `
    :host {
      display: inline-block;
    }
    .link {
      color: var(--studio-placeholder-text-muted, var(--et-surface-text-muted));
    }
    .link.is-active {
      color: var(--studio-placeholder-text, var(--et-surface-text));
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
    <et-hoerbar-nav-item label="Entdecken" href="/" active />
    <et-hoerbar-nav-item label="Bibliothek" href="/bibliothek" />
    <et-hoerbar-nav-item label="Suche" href="/suche" />
  `,
  imports: [NavItem],
  styles: `
    :host {
      display: flex;
      gap: 24px;
      padding: 20px;
      background: var(--studio-placeholder-background, var(--et-surface-background));
    }
  `,
})
export default class DirectionComponent {}
