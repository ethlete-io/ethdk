import { Directive, input } from '@angular/core';
import { DragHandleDirective } from '@ethlete/core';

/**
 * The overlay of a collapsed picture-in-picture window that restores it when dragged by its
 * `dragHandle`.
 */
@Directive({
  selector: '[etPipCollapseOverlay]',
  host: {
    class: 'et-pip-window__collapse-overlay',
    '(pointerdown)': 'dragHandle().startGesture($event)',
  },
})
export class PipCollapseOverlayDirective {
  public dragHandle = input.required<DragHandleDirective>();
}
