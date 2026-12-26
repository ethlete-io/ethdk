import { afterNextRender, computed, DestroyRef, Directive, inject, input, signal } from '@angular/core';
import { applyHostListener, injectHostElement, RuntimeError } from '@ethlete/core';
import { SORTABLE_ERROR_CODES } from '../sortable-errors';
import { applySortableKeys, roleForGeneric } from './internals/sortable-keys';
import { pressesControl } from './internals/sortable-press-target';
import { SortableHandleDirective } from './sortable-handle.directive';
import { SORTABLE_ITEM_TOKEN, SORTABLE_LIST_TOKEN } from './sortable.tokens';

const TOUCH_HOLD_DELAY_MS = 250;

// The innermost item of nested lists takes the press. Stopping the event would keep open overlays from closing on it.
const claimedPresses = /* @__PURE__ */ new WeakSet<PointerEvent>();

type SortableItemPress = { event: PointerEvent; source: HTMLElement; touchHoldDelay?: number };

/**
 * One item of an `[etSortableList]`. It drags as a whole, by touch after a short hold, and is a tab
 * stop for sorting by keyboard, unless an `[etSortableHandle]` inside it takes over. Track the items by identity, not by index.
 */
@Directive({
  selector: '[etSortableItem]',
  exportAs: 'etSortableItem',
  providers: [{ provide: SORTABLE_ITEM_TOKEN, useExisting: SortableItemDirective }],
  host: {
    class: 'et-sortable-item et-focus-ring',
    '[class.et-sortable-item--grabbable]': 'dragsAsWhole()',
    '[class.et-sortable-item--dragging]': 'isDragging()',
    '[attr.role]': 'role',
    '[attr.tabindex]': 'tabIndex()',
    '[attr.aria-roledescription]': 'dragsAsWhole() ? labels()?.itemRole : null',
    '[attr.aria-description]': 'dragsAsWhole() ? labels()?.keys : null',
    '[style.touch-action]': "dragsAsWhole() ? 'manipulation' : null",
    '[style.-webkit-touch-callout]': "dragsAsWhole() ? 'none' : null",
  },
})
export class SortableItemDirective {
  // An item can host a nested list itself, so its own element must not answer for the parent list.
  private list = inject(SORTABLE_LIST_TOKEN, { optional: true, skipSelf: true });
  public element = injectHostElement();

  /** Names the item in the announcements and on its handle, for example its title. */
  public sortableLabel = input('');

  private handles = signal<SortableHandleDirective[]>([]);

  /** Whether this item is being dragged. */
  public isDragging = computed(() => this.list?.draggedItem() === this);
  public canDrag = computed(() => !!this.list && !this.list.sortableDisabled());
  protected dragsAsWhole = computed(() => this.canDrag() && !this.handles().length);
  public labels = computed(() => this.list?.resolvedLabels());
  public name = computed(() => this.sortableLabel() || (this.labels()?.item ?? ''));
  protected role = roleForGeneric(this.element, 'listitem');
  private ownTabIndex = this.element.getAttribute('tabindex');
  protected tabIndex = computed(() => {
    if (this.handles().length) return this.ownTabIndex;

    // Not removed while disabled: a list that locks itself to save a drop would lose the focus.
    return this.canDrag() ? (this.ownTabIndex ?? 0) : -1;
  });

  constructor() {
    this.list?.registerItem(this);
    inject(DestroyRef).onDestroy(() => this.list?.unregisterItem(this));

    applyHostListener('pointerdown', (event) => {
      if (this.dragsAsWhole()) this.press({ event, source: this.element, touchHoldDelay: TOUCH_HOLD_DELAY_MS });
    });

    applySortableKeys({ item: () => this, isActive: () => this.dragsAsWhole() });

    // A native drag of an image or a selection would end the pointer gesture with a pointercancel.
    applyHostListener('dragstart', (event) => {
      if (this.list?.isPressed(this)) event.preventDefault();
    });

    if (ngDevMode) {
      afterNextRender(() => {
        if (!this.list) {
          throw new RuntimeError(
            SORTABLE_ERROR_CODES.ITEM_OUTSIDE_LIST,
            '[SortableItemDirective] etSortableItem must be placed inside an [etSortableList] element.',
            { element: this.element },
          );
        }
      });
    }
  }

  public registerHandle(handle: SortableHandleDirective) {
    this.handles.update((handles) => [...handles, handle]);
  }

  public unregisterHandle(handle: SortableHandleDirective) {
    this.handles.update((handles) => handles.filter((candidate) => candidate !== handle));
  }

  public pressKey(press: { key: string; isRepeat: boolean; source: HTMLElement }) {
    return this.list?.pressKey({ ...press, item: this }) ?? false;
  }

  public leave(source: HTMLElement) {
    this.list?.leave(source);
  }

  public press({ event, source, touchHoldDelay = 0 }: SortableItemPress) {
    if (event.button !== 0 || claimedPresses.has(event) || !this.canDrag() || pressesControl(event, source)) return;

    claimedPresses.add(event);
    this.list?.press({ event, item: this, source, touchHoldDelay });
  }
}
