import { afterNextRender, computed, DestroyRef, Directive, HostAttributeToken, inject } from '@angular/core';
import { applyHostListener, injectHostElement, RuntimeError } from '@ethlete/core';
import { SORTABLE_ERROR_CODES } from '../sortable-errors';
import { applySortableKeys, roleForGeneric } from './internals/sortable-keys';
import { SORTABLE_ITEM_TOKEN } from './sortable.tokens';

/** Drags its `[etSortableItem]`, by pointer and by keyboard. An item with a handle no longer drags from anywhere else. */
@Directive({
  selector: '[etSortableHandle]',
  exportAs: 'etSortableHandle',
  host: {
    class: 'et-sortable-handle et-focus-ring',
    '[class.et-sortable-handle--grabbable]': 'item?.canDrag()',
    '[attr.role]': 'role',
    '[attr.tabindex]': 'tabIndex()',
    '[attr.aria-label]': 'accessibleLabel()',
    '[attr.aria-description]': 'item?.canDrag() ? item?.labels()?.keys : null',
    '[attr.aria-disabled]': 'item?.canDrag() ? null : true',
    '[style.touch-action]': "item?.canDrag() ? 'none' : null",
  },
})
export class SortableHandleDirective {
  private element = injectHostElement();
  protected item = inject(SORTABLE_ITEM_TOKEN, { optional: true });
  private staticAriaLabel = inject(new HostAttributeToken('aria-label'), { optional: true });
  protected role = roleForGeneric(this.element, 'button');
  protected tabIndex = computed(() => {
    if (this.element.tagName === 'BUTTON') return null;

    return this.item?.canDrag() ? 0 : -1;
  });
  protected accessibleLabel = computed(
    () => this.staticAriaLabel ?? this.item?.labels()?.handle(this.item.name()) ?? null,
  );

  constructor() {
    this.item?.registerHandle(this);
    inject(DestroyRef).onDestroy(() => this.item?.unregisterHandle(this));

    applyHostListener('pointerdown', (event) => this.item?.press({ event, source: this.element }));
    applySortableKeys({ item: () => this.item, isActive: () => !!this.item?.canDrag() });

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
