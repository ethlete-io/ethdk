import { afterNextRender, DestroyRef, Directive, inject } from '@angular/core';
import { applyHostListener, injectHostElement, RuntimeError } from '@ethlete/core';
import { SORTABLE_ERROR_CODES } from '../sortable-errors';
import { SORTABLE_ITEM_TOKEN } from './sortable.tokens';

/** Drags its `[etSortableItem]`. An item with a handle no longer drags from anywhere else. */
@Directive({
  selector: '[etSortableHandle]',
  exportAs: 'etSortableHandle',
  host: {
    class: 'et-sortable-handle',
    '[style.touch-action]': "item?.canDrag() ? 'none' : null",
  },
})
export class SortableHandleDirective {
  private element = injectHostElement();
  protected item = inject(SORTABLE_ITEM_TOKEN, { optional: true });

  constructor() {
    this.item?.registerHandle(this);
    inject(DestroyRef).onDestroy(() => this.item?.unregisterHandle(this));

    applyHostListener('pointerdown', (event) => this.item?.press({ event, source: this.element }));

    if (ngDevMode) {
      afterNextRender(() => {
        if (!this.item) {
          throw new RuntimeError(
            SORTABLE_ERROR_CODES.HANDLE_OUTSIDE_ITEM,
            '[SortableHandleDirective] etSortableHandle must be placed inside an [etSortableItem] element.',
            { element: this.element },
          );
        }
      });
    }
  }
}
