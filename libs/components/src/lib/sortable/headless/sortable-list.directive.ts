import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  AfterRenderRef,
  booleanAttribute,
  computed,
  DestroyRef,
  Directive,
  effect,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  DragGestureEvent,
  dragGestureFrom,
  injectHostElement,
  injectPrefersReducedMotion,
  injectRenderer,
  injectStyleManager,
} from '@ethlete/core';
import {
  EMPTY,
  exhaustMap,
  filter,
  finalize,
  fromEvent,
  merge,
  Subject,
  Subscription,
  switchMap,
  take,
  takeUntil,
  tap,
  timer,
} from 'rxjs';
import { createAutoScroller, findScrollableAncestor } from '../../internals/auto-scroll';
import { FocusRingStylesComponent } from '../../focus-ring';
import { injectLiveRegion } from '../../internals/live-region';
import { sortByDomOrder } from '../../internals/dom-order';
import { injectSortableLabels, SortableLabelContext, SortableLabels } from '../sortable-labels';
import { SortableStylesComponent } from '../sortable-styles.component';
import { roleForGeneric } from './internals/sortable-keys';
import {
  elementsBetween,
  landingShifts,
  landingStart,
  resolveLanding,
  SortableSlot,
} from './internals/sortable-geometry';
import { SortableItemDirective } from './sortable-item.directive';
import { SORTABLE_LIST_TOKEN } from './sortable.tokens';
import { SortableSortChangeEvent } from './sortable.types';

const SLIDE_DURATION_MS = 160;
const SLIDE_TRANSITION = /* @__PURE__ */ (() => `translate ${SLIDE_DURATION_MS}ms ease`)();

type SortablePress = {
  event: PointerEvent;
  item: SortableItemDirective;
  source: HTMLElement;
  touchHoldDelay: number;
};

type SortableShift = { element: HTMLElement; offset: number; transition?: string };

type SortableDrag = {
  item: SortableItemDirective;
  /** The focused element of a lift by keyboard, `null` for a drag by pointer. */
  keySource: HTMLElement | null;
  size: number;
  grabOffset: number;
  clientX: number;
  clientY: number;
  from: number;
  to: number;
};

/**
 * A vertical list whose `[etSortableItem]` elements the user sorts by dragging or by keyboard. It never changes the data:
 * apply each `sortChange` event yourself, at once, for example with `moveItem`.
 */
@Directive({
  selector: '[etSortableList]',
  exportAs: 'etSortableList',
  providers: [{ provide: SORTABLE_LIST_TOKEN, useExisting: SortableListDirective }],
  host: {
    class: 'et-sortable-list',
    '[attr.role]': 'role',
    '[class.et-sortable-list--dragging]': 'isDragging()',
  },
})
export class SortableListDirective {
  private liveRegion = injectLiveRegion('assertive');
  private injectedLabels = injectSortableLabels();
  private document = inject(DOCUMENT);
  private injector = inject(Injector);
  private renderer = injectRenderer();
  private prefersReducedMotion = injectPrefersReducedMotion();

  /** Turns sorting off. A drag that is under way ends without a `sortChange` event. */
  public sortableDisabled = input(false, { transform: booleanAttribute });

  /** Overrides single strings of this list. See {@link SortableLabels}. */
  public labels = input<Partial<SortableLabels> | null>(null);

  /** Emits when an item was dropped at another index. */
  public sortChange = output<SortableSortChangeEvent>();

  /** The strings in effect here: the injected label set with this instance's `labels` applied. */
  public resolvedLabels = computed<SortableLabels>(() => ({ ...this.injectedLabels(), ...this.labels() }));

  public draggedItem = signal<SortableItemDirective | null>(null);

  /** Whether an item is being dragged. */
  public isDragging = computed(() => this.draggedItem() !== null);

  protected role = roleForGeneric(injectHostElement(), 'list');
  private items = signal<SortableItemDirective[]>([]);
  private slideTransition = computed(() => (this.prefersReducedMotion() ? 'none' : SLIDE_TRANSITION));
  private press$ = new Subject<SortablePress>();
  private pressedItem: SortableItemDirective | null = null;
  private drag: SortableDrag | null = null;
  private offsets = new Map<HTMLElement, number>();
  private pendingSettle: AfterRenderRef | null = null;
  private settleTimer: Subscription | null = null;

  private autoScroller = createAutoScroller({
    document: this.document,
    axis: 'y',
    onScroll: () => this.place(),
    getScrollElement: () => {
      const page = this.document.scrollingElement as HTMLElement | null;
      const box = findScrollableAncestor(this.drag?.item.element ?? null, 'y');

      return box === this.document.body ? page : (box ?? page);
    },
  });

  constructor() {
    const styleManager = injectStyleManager();

    styleManager.mount(FocusRingStylesComponent);
    styleManager.mount(SortableStylesComponent);

    this.press$
      .pipe(
        exhaustMap(({ event, item, source, touchHoldDelay }) => {
          this.pressedItem = item;

          return dragGestureFrom(event, source, { touchHoldDelay }).pipe(
            tap((gesture) => this.handleGesture(item, gesture)),
            finalize(() => (this.pressedItem = null)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();

    toObservable(this.isDragging)
      .pipe(
        switchMap((dragging) =>
          dragging
            ? merge(
                // eslint-disable-next-line ethlete/prefer-scroll-state
                fromEvent(this.document, 'scroll', { capture: true, passive: true }).pipe(tap(() => this.place())),
                fromEvent<KeyboardEvent>(this.document, 'keydown', { capture: true }).pipe(
                  filter((event) => event.key === 'Escape' && !!this.drag),
                  tap((event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    this.drop(false);
                  }),
                ),
              )
            : EMPTY,
        ),
        takeUntilDestroyed(),
      )
      .subscribe();

    effect(() => {
      if (this.sortableDisabled()) untracked(() => this.drop(false));
    });

    effect(() => {
      this.items();
      untracked(() => {
        if (this.drag) afterNextRender({ mixedReadWrite: () => this.place() }, { injector: this.injector });
      });
    });

    inject(DestroyRef).onDestroy(() => {
      this.autoScroller.stop();
      this.settleTimer?.unsubscribe();
    });
  }

  public registerItem(item: SortableItemDirective) {
    this.items.update((items) => [...items, item]);
  }

  public unregisterItem(item: SortableItemDirective) {
    this.items.update((items) => items.filter((candidate) => candidate !== item));
    if (this.drag?.item === item) this.drop(false);
  }

  public press(press: SortablePress) {
    this.press$.next(press);
  }

  public isPressed(item: SortableItemDirective) {
    return this.pressedItem === item;
  }

  /** Whether the key was one of the list's own. */
  public pressKey(press: { key: string; isRepeat: boolean; item: SortableItemDirective; source: HTMLElement }) {
    const { key, isRepeat, item, source } = press;
    const drag = this.drag;

    if (drag && drag.keySource !== source) return false;

    if (key === ' ' || key === 'Enter') {
      if (isRepeat) return true;
      if (drag) this.drop(true);
      else this.lift({ item, keySource: source, at: { clientX: 0, clientY: 0 } });

      return true;
    }

    if (!drag) return false;

    const last = this.items().length - 1;
    const targets: Record<string, number> = { ArrowUp: drag.to - 1, ArrowDown: drag.to + 1, Home: 0, End: last };
    const target = targets[key];

    if (target === undefined) return false;

    const to = Math.min(Math.max(target, 0), last);

    if (to === drag.to) return true;

    drag.to = to;
    this.place();
    this.announce('moved', { item, position: to + 1 });

    return true;
  }

  public leave(source: HTMLElement) {
    // A window that loses the focus blurs the element too, but keeps it as the active one.
    if (this.drag?.keySource === source && this.document.activeElement !== source) this.drop(false);
  }

  private handleGesture(item: SortableItemDirective, gesture: DragGestureEvent) {
    if (gesture.type === 'start') this.lift({ item, keySource: null, at: gesture.data });
    if (gesture.type === 'move') this.move(gesture.data);
    if (gesture.type === 'end') {
      this.move(gesture.data);
      this.drop(true);
      this.swallowNextClick();
    }
    if (gesture.type === 'cancelled') this.drop(false);
  }

  private lift(options: {
    item: SortableItemDirective;
    keySource: HTMLElement | null;
    at: { clientX: number; clientY: number };
  }) {
    const { item, keySource, at } = options;

    if (this.sortableDisabled()) return;

    this.drop(false);

    this.pendingSettle?.destroy();
    this.rest();

    const rect = item.element.getBoundingClientRect();
    const from = this.orderedItems().indexOf(item);

    this.drag = {
      item,
      keySource,
      size: rect.height,
      grabOffset: at.clientY - rect.top,
      clientX: at.clientX,
      clientY: at.clientY,
      from,
      to: from,
    };
    this.draggedItem.set(item);
    this.offsets.set(item.element, 0);

    const isStatic = getComputedStyle(item.element).position === 'static';

    this.renderer.setStyle(item.element, { zIndex: '1', ...(isStatic ? { position: 'relative' } : {}) });
    this.place();
    this.announce('lifted', { item, position: from + 1 });
    if (!keySource) this.autoScroller.start(at);
  }

  private move(at: { clientX: number; clientY: number }) {
    if (!this.drag) return;

    this.drag.clientX = at.clientX;
    this.drag.clientY = at.clientY;
    this.autoScroller.update(at);

    const to = this.drag.to;

    this.place();
    if (this.drag.to !== to) this.announce('moved', { item: this.drag.item, position: this.drag.to + 1 });
  }

  private orderedItems() {
    return sortByDomOrder(this.items(), (item) => item.element);
  }

  private place() {
    const drag = this.drag;

    if (!drag) return;

    const items = this.orderedItems();
    const elements = items.map((item) => item.element);
    const slots = elements.map((element) => this.restingSlotOf(element));
    const first = slots[0];
    const last = slots[slots.length - 1];

    drag.from = items.indexOf(drag.item);

    const resting = slots[drag.from];

    if (!first || !last || !resting) return;

    if (drag.keySource) drag.to = Math.min(drag.to, slots.length - 1);

    // Kept inside the list: an item past its end would grow the scroll box, and auto-scroll would never stop.
    const lowest = last.start + last.size - drag.size;
    const start = drag.keySource
      ? landingStart({ slots, from: drag.from, to: drag.to })
      : Math.max(Math.min(drag.clientY - drag.grabOffset, lowest), first.start);

    if (!drag.keySource) drag.to = resolveLanding({ slots, from: drag.from, to: drag.to, start });

    const { slotShifts, gapShifts } = landingShifts({ slots, from: drag.from, to: drag.to });

    elements.forEach((element, index) => {
      if (index === drag.from && drag.keySource) this.slideIntoView({ element, offset: start - resting.start });
      else if (index === drag.from) this.shift({ element, offset: start - resting.start, transition: 'none' });
      else this.shift({ element, offset: slotShifts[index] ?? 0 });

      const next = elements[index + 1];

      if (!next) return;

      for (const between of elementsBetween({ before: element, after: next })) {
        this.shift({ element: between, offset: gapShifts[index] ?? 0 });
      }
    });
  }

  /** Where the element sits in the real layout, also while a slide is still running. */
  private restingSlotOf(element: HTMLElement): SortableSlot {
    const rect = element.getBoundingClientRect();
    const size = this.drag?.item.element === element ? this.drag.size : rect.height;

    return { start: rect.top + rect.height / 2 - size / 2 - this.drawnOffsetOf(element), size };
  }

  private drawnOffsetOf(element: HTMLElement) {
    const offset = this.offsets.get(element);

    if (offset === undefined) return 0;

    const translate = getComputedStyle(element).translate;

    if (!translate) return offset;

    // A computed translate drops the y value when it is 0, as it is while a slide starts.
    return Number.parseFloat(translate.split(' ')[1] ?? '0');
  }

  private shift({ element, offset, transition = this.slideTransition() }: SortableShift) {
    if (Math.abs(offset - (this.offsets.get(element) ?? 0)) < 0.5) return;

    this.renderer.setStyle(element, { transition, translate: `0px ${offset}px` });
    this.offsets.set(element, offset);
  }

  private slideIntoView({ element, offset }: SortableShift) {
    const drawn = this.drawnOffsetOf(element);

    if (Math.abs(offset - (this.offsets.get(element) ?? 0)) < 0.5) return;

    this.shift({ element, offset, transition: 'none' });
    element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    this.renderer.setStyle(element, { translate: `0px ${drawn}px` });
    element.getBoundingClientRect();
    this.renderer.setStyle(element, { transition: this.slideTransition(), translate: `0px ${offset}px` });
  }

  private announce(
    kind: 'lifted' | 'moved' | 'dropped' | 'canceled',
    { item, position }: { item: SortableItemDirective; position: number },
  ) {
    const region = this.liveRegion();
    const labels = this.resolvedLabels();
    const context: SortableLabelContext = { name: item.name(), position, count: this.items().length };

    if (region) region.textContent = position ? labels[kind](context) : labels.removed(context.name);
  }

  private drop(commit: boolean) {
    const drag = this.drag;

    if (!drag) return;

    this.autoScroller.stop();
    this.drag = null;
    this.draggedItem.set(null);

    const drawnTops = new Map(
      [...this.offsets.keys()].map((element) => [element, element.getBoundingClientRect().top]),
    );

    const active = this.document.activeElement as HTMLElement | null;
    const focused = active && drag.item.element.contains(active) ? active : null;

    if (commit && drag.from !== drag.to) this.sortChange.emit({ previousIndex: drag.from, currentIndex: drag.to });

    // The offsets have to live until the new order is rendered. Dropped earlier, the old order shows for a frame.
    this.pendingSettle = afterNextRender(
      {
        mixedReadWrite: () => {
          // Moving an element in the DOM takes the focus from it.
          if (focused?.isConnected && this.document.activeElement === this.document.body) {
            focused.focus({ preventScroll: true });
          }

          this.settle({ drawnTops, inView: drag.keySource && focused ? drag.item.element : null });
          this.announce(commit ? 'dropped' : 'canceled', {
            item: drag.item,
            position: this.orderedItems().indexOf(drag.item) + 1,
          });
        },
      },
      { injector: this.injector },
    );
  }

  private settle(options: { drawnTops: ReadonlyMap<HTMLElement, number>; inView: HTMLElement | null }) {
    const { drawnTops, inView } = options;
    const elements = [...drawnTops.keys()];

    for (const element of elements) this.renderer.setStyle(element, { transition: 'none', translate: 'none' });

    const remaining = elements.map((element) => (drawnTops.get(element) ?? 0) - element.getBoundingClientRect().top);

    inView?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });

    if (this.prefersReducedMotion()) {
      this.rest();

      return;
    }

    elements.forEach((element, index) => this.renderer.setStyle(element, { translate: `0px ${remaining[index]}px` }));
    elements[0]?.getBoundingClientRect();
    for (const element of elements) {
      this.renderer.setStyle(element, { transition: SLIDE_TRANSITION, translate: '0px 0px' });
    }

    this.settleTimer = timer(SLIDE_DURATION_MS)
      .pipe(tap(() => this.rest()))
      .subscribe();
  }

  private rest() {
    this.settleTimer?.unsubscribe();

    for (const element of this.offsets.keys()) {
      this.renderer.setStyle(element, { transition: null, translate: null, zIndex: null, position: null });
    }

    this.offsets.clear();
  }

  private swallowNextClick() {
    fromEvent<MouseEvent>(this.document, 'click', { capture: true })
      .pipe(
        takeUntil(timer(0)),
        take(1),
        tap((click) => {
          click.preventDefault();
          click.stopPropagation();
        }),
      )
      .subscribe();
  }
}
