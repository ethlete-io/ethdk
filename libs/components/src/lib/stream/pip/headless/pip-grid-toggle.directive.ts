import { Directive, inject } from '@angular/core';
import { PIP_CHROME_REF_TOKEN } from './pip-chrome-ref.token';

/**
 * Makes the host a button that toggles the picture-in-picture chrome between one stream and a
 * grid.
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
