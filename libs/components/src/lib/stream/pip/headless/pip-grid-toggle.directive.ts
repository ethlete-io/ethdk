import { Directive, inject } from '@angular/core';
import { PIP_CHROME_REF_TOKEN } from './pip-chrome-ref.token';

/**
 * Apply to a button to toggle between the featured stream and the picture-in-picture grid.
 */
@Directive({
  selector: '[etPipGridToggle]',
  host: {
    class: 'et-stream-pip-chrome__view-btn',
    type: 'button',
    '[attr.aria-label]': 'chrome?.state?.gridToggleLabel()',
    '(click)': 'toggle($event)',
  },
})
export class PipGridToggleDirective {
  protected chrome = inject(PIP_CHROME_REF_TOKEN, { optional: true });

  public toggle(event: Event) {
    event.stopPropagation();
    this.chrome?.animations.toggleMultiView();
  }
}
