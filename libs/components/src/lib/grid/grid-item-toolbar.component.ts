import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Projects grid-item actions into a toolbar and stops pointer-down events there from starting a
 * tile drag.
 */
@Component({
  selector: 'et-grid-item-toolbar, [et-grid-item-toolbar]',
  template: `<ng-content />`,
  styleUrl: './grid-item-toolbar.component.css',
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'et-grid-item-toolbar',
    '(pointerdown)': '$event.stopPropagation()',
  },
})
export class GridItemToolbarComponent {}
