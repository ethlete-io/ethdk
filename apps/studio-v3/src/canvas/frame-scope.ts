/* eslint-disable ethlete/no-dom-query -- the ids are the agent's own markup; no Angular query sees them */
import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { watchDrawingIds } from './frame-drawing-ids';
import { holdRestingPopover } from './frame-modals';
import { NOT_KEPT } from './kept-page';

const INTERACTIVE = 'label, a[href], button, input, select, textarea, summary';

/** Makes a canvas frame's radio groups, `label for`, `popovertarget` and drawings its own, while every frame shares one document with the ids and names the agent wrote. Goes on a `form`: a radio group ends at its form owner. */
@Directive({
  selector: 'form[etFrameScope]',
  host: {
    novalidate: '',
    '(click)': 'resolveInFrame($event)',
    '(reset)': 'holdOwnReset($event)',
  },
})
export class FrameScopeDirective {
  private elementRef = inject<ElementRef<HTMLFormElement>>(ElementRef);
  private frame = this.elementRef.nativeElement;

  public constructor() {
    inject(DestroyRef).onDestroy(watchDrawingIds(this.frame));
  }

  protected holdOwnReset(event: Event) {
    if (event.target === this.frame) event.preventDefault();
  }

  protected resolveInFrame(event: Event) {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const element = event.target.closest(INTERACTIVE);
    if (element instanceof HTMLLabelElement && element.htmlFor) this.activateOwnControl(event, element);
    if (element instanceof HTMLButtonElement) {
      this.aimAtOwnPopover(event, element);
      if (!event.defaultPrevented) holdRestingPopover(element.popoverTargetElement);
    }
  }

  private activateOwnControl(event: Event, label: HTMLLabelElement) {
    const own = this.ownById(label.htmlFor);
    if (own === label.control) return;
    event.preventDefault();
    own?.focus();
    own?.click();
  }

  private aimAtOwnPopover(event: Event, button: HTMLButtonElement) {
    const id = button.getAttribute('popovertarget');
    if (!id) return;
    const own = this.ownById(id);
    if (own === button.popoverTargetElement) return;
    if (own) button.popoverTargetElement = own;
    else event.preventDefault();
  }

  private ownById(id: string) {
    return this.frame.querySelector<HTMLElement>(`#${CSS.escape(id)}${NOT_KEPT}`);
  }
}
