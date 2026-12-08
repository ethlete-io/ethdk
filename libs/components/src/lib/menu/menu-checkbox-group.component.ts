import { Component, ViewEncapsulation } from '@angular/core';
import { MENU_SELECTION_GROUP_MULTIPLE, MenuSelectionGroupDirective } from './headless';

/**
 * A group of checkbox items inside an `et-menu` that share a multiple-selection value.
 */
@Component({
  selector: 'et-menu-checkbox-group',
  template: `
    <ng-content select="et-menu-group-label" />
    <ng-content />
  `,
  encapsulation: ViewEncapsulation.None,
  providers: [{ provide: MENU_SELECTION_GROUP_MULTIPLE, useValue: true }],
  hostDirectives: [
    {
      directive: MenuSelectionGroupDirective,
      inputs: ['value', 'touched', 'disabled', 'invalid', 'errors', 'required', 'name'],
      outputs: ['valueChange', 'touchedChange', 'touch'],
    },
  ],
  host: {
    class: 'et-menu-group et-menu-checkbox-group',
  },
})
export class MenuCheckboxGroupComponent {}
