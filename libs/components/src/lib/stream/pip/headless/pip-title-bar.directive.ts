import { Directive, computed, inject } from '@angular/core';
import { DragHandleDirective, signalHostElementDimensions } from '@ethlete/core';

/**
 * Makes the host the picture-in-picture window's drag handle and measures its height for the
 * window layout.
 */
@Directive({
  selector: '[etPipTitleBar]',
  hostDirectives: [
    {
      directive: DragHandleDirective,
      inputs: ['disabled: dragDisabled'],
      outputs: ['dragTapped', 'dragStarted', 'dragMoved', 'dragEnded'],
    },
  ],
  host: {
    class: 'et-pip-window__title-bar',
  },
})
export class PipTitleBarDirective {
  public dragHandle = inject(DragHandleDirective);
  private dims = signalHostElementDimensions();

  public titleBarH = computed(() => this.dims().client?.height ?? 32);
}
