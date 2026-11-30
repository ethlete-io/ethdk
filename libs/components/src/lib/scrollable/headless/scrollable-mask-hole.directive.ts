import { DestroyRef, Directive, booleanAttribute, effect, inject, input } from '@angular/core';
import { injectHostElement, signalHostElementDimensions } from '@ethlete/core';
import { SCROLLABLE_MASK_HOLES, ScrollableMaskHoleRef } from './scrollable-mask-holes';

/**
 * Keeps the box of this element out of the scrollable's edge masks, so a sticky child stays fully
 * visible at the edge while the content around it still fades. Put it on a descendant of `et-scrollable`.
 */
@Directive({
  selector: '[etScrollableMaskHole]',
})
export class ScrollableMaskHoleDirective {
  private scrollable = inject(SCROLLABLE_MASK_HOLES, { optional: true });
  private element = injectHostElement();
  public enabled = input(true, { alias: 'etScrollableMaskHole', transform: booleanAttribute });

  private dimensions = signalHostElementDimensions();

  constructor() {
    const scrollable = this.scrollable;

    if (!scrollable) return;

    const hole: ScrollableMaskHoleRef = { element: this.element, dimensions: this.dimensions };

    effect(() => {
      if (this.enabled()) {
        scrollable.registerMaskHole(hole);
      } else {
        scrollable.unregisterMaskHole(hole);
      }
    });

    inject(DestroyRef).onDestroy(() => scrollable.unregisterMaskHole(hole));
  }
}
