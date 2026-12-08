import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Renders a horizontal divider between menu items with `separator` semantics.
 */
@Component({
  selector: 'et-menu-separator',
  template: ``,
  styleUrl: './menu-separator.component.css',
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'et-menu-separator',
    role: 'separator',
    'aria-orientation': 'horizontal',
  },
})
export class MenuSeparatorComponent {}
