import { Component, ViewEncapsulation } from '@angular/core';
import { MenuSelectionGroupDirective } from './headless';

/**
 * A group of radio items inside an `et-menu` where exactly one can be selected.
 */
@Component({
  selector: 'et-menu-radio-group',
  template: `
    <ng-content select="et-menu-group-label" />
    <ng-content />
  `,
  encapsulation: ViewEncapsulation.None,
  hostDirectives: [
    {
      directive: MenuSelectionGroupDirective,
      inputs: ['value', 'touched', 'disabled', 'invalid', 'errors', 'required', 'name'],
      outputs: ['valueChange', 'touchedChange', 'touch'],
    },
  ],
  host: {
    class: 'et-menu-group et-menu-radio-group',
  },
})
export class MenuRadioGroupComponent {}
