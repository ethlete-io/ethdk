import { Component, ViewEncapsulation } from '@angular/core';
import { SplitButtonDirective } from './headless';

/**
 * A button with a main action and an attached menu trigger for related actions, styled like
 * `et-button`.
 */
@Component({
  selector: 'et-split-button',
  template: `<ng-content />`,
  styleUrl: './split-button.component.css',
  encapsulation: ViewEncapsulation.None,
  hostDirectives: [SplitButtonDirective],
  host: {
    class: 'et-split-button',
  },
})
export class SplitButtonComponent {}
