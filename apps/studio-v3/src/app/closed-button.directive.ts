import { DestroyRef, Directive, Renderer2, booleanAttribute, inject, input } from '@angular/core';
import { injectHostElement } from '@ethlete/core';

/**
 * Closes an SDK button that keeps its place in the tab order, so its tooltip can say why on hover and focus.
 * Never set `disabled` of the button at the same time: it takes the button out of the tab order.
 */
@Directive({
  selector: '[etClosedButton]',
  host: {
    '[attr.aria-disabled]': 'etClosedButton() ? true : null',
    '[class.pointer-events-auto]': 'etClosedButton()',
  },
})
export class ClosedButtonDirective {
  public etClosedButton = input(false, { transform: booleanAttribute });

  constructor() {
    // A capture listener: the tooltip hides on a click it hears, and the reason would go with it.
    const unlisten = inject(Renderer2).listen(
      injectHostElement(),
      'click',
      (event: MouseEvent) => {
        if (this.etClosedButton()) event.stopImmediatePropagation();
      },
      { capture: true },
    );
    inject(DestroyRef).onDestroy(unlisten);
  }
}
