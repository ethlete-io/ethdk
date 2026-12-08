import { Component, ViewEncapsulation } from '@angular/core';

/**
 * The toolbar of an `et-grid-item` that holds its drag handle and actions.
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
