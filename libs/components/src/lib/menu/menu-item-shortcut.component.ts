import { Component, ViewEncapsulation } from '@angular/core';

/**
 * The keyboard shortcut hint shown at the end of an `et-menu` item.
 */
@Component({
  selector: 'et-menu-item-shortcut',
  template: `<ng-content />`,
  styleUrl: './menu-item-shortcut.component.css',
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'et-menu-item-shortcut',
    'aria-hidden': 'true',
  },
})
export class MenuItemShortcutComponent {}
