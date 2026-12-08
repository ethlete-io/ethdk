import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Displays a projected keyboard shortcut hint at the end of a menu item and hides it from
 * assistive technology.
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
