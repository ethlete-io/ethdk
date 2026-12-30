import { SCROLLABLE_MASK_HOLES, ScrollableMaskHoleRef } from './scrollable-mask-holes';
import {
  DestroyRef,
  Directive,
  ElementRef,
  Signal,
  TemplateRef,
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  numberAttribute,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  CursorDragScrollVelocity,
  RuntimeError,
  ScrollObserverDirective,
  injectHostElement,
  ScrollToElementOptions,
  getElementScrollCoordinates,
  getScrollContainerTarget,
  getScrollItemTarget,
  injectRenderer,
  provideBreakpointInstance,
  signalElementChildren,
  signalElementDimensions,
  signalElementIntersection,
  signalElementScrollState,
  signalHostAttributes,
  signalHostClasses,
  signalHostStyles,
  typedBreakpointTransform,
  mountEasingTokens,
} from '@ethlete/core';
import { EMPTY, fromEvent, map, merge, switchMap, take, tap } from 'rxjs';
import { renderedScale } from './internals/rendered-scale';
import { projectScrollStep, useScrollStepInFlight } from './internals/scroll-step-in-flight';
import { ResolvedScrollableChrome, ScrollableChrome } from './scrollable-chrome';
import { SCROLLABLE_ERROR_CODES } from './scrollable-errors';
import { SCROLLABLE_SCROLL_CONTAINER } from './scrollable-scroll-container';
import {
  ScrollableDirection,
  ScrollableItemSize,
  ScrollableScrollMode,
  ScrollableScrollOrigin,
} from './scrollable.types';

const SCROLLABLE_IGNORE_CHILD_ATTRIBUTE = 'etScrollableIgnoreChild';

const isScrollableChildIgnored = (el: HTMLElement) => {
  const attr = el.attributes.getNamedItem(SCROLLABLE_IGNORE_CHILD_ATTRIBUTE)?.value;
  return attr === 'true' || attr === '';
};

const SCROLL_EDGE_TOLERANCE_PX = 1;

const isSameOffset = (a: number, b: number) => Math.abs(a - b) <= SCROLL_EDGE_TOLERANCE_PX;

const SENTINEL_COUNT = 2;

type TrackInsets = { start: number; end: number };

type StepTarget = Omit<ScrollToElementOptions, 'container'> & { ignoreForcedOrigin?: boolean };

const NO_INSETS: TrackInsets = { start: 0, end: 0 };

const resolveScrollPadding = (value: string, size: number) => {
  const length = parseFloat(value) || 0;

  return value?.endsWith('%') ? (length / 100) * size : length;
};

const ELEMENT_INTERSECTION_THRESHOLD = /* @__PURE__ */ (() => [
  ...Array.from({ length: 21 }, (_, i) => i * 0.05),
  0.01,
  0.005,
  0.001,
  0.99,
  0.995,
  0.999,
])();

/**
 * Headless scroll container: scroll by item or smoothly in either direction, with origin, margin
 * and optional custom scrollbars. Pair it with buttons and masks.
 */
@Directive({
  selector: '[etScrollable]',
  exportAs: 'etScrollable',
  providers: [
    provideBreakpointInstance(ScrollableDirective),
    { provide: SCROLLABLE_SCROLL_CONTAINER, useFactory: () => inject(ScrollableDirective).getScrollContainerRef() },
    { provide: SCROLLABLE_MASK_HOLES, useExisting: ScrollableDirective },
  ],
  host: {
    class: 'et-scrollable',
  },
})
export class ScrollableDirective {
  private hostElement = injectHostElement();
  private renderer = injectRenderer();

  public itemSize = input('auto', { transform: typedBreakpointTransform<ScrollableItemSize>('auto') });
  public direction = input('horizontal', {
    transform: typedBreakpointTransform<ScrollableDirection>('horizontal'),
  });
  public scrollMode = input('container', {
    transform: typedBreakpointTransform<ScrollableScrollMode>('container'),
  });
  public scrollOrigin = input<ScrollableScrollOrigin>('auto');
  public scrollMargin = input(0, { transform: (value: unknown) => numberAttribute(value, 0) });
  public renderScrollbars = input(false, { transform: booleanAttribute });

  /** @internal */
  public scrollContainerRef = signal<ElementRef<HTMLElement> | null>(null);

  private childIntersectionsActivated = signal(false);

  private allScrollableChildren = signalElementChildren(this.scrollContainerRef, {
    mutations: { childList: true, subtree: true, attributeFilter: [SCROLLABLE_IGNORE_CHILD_ATTRIBUTE] },
  });

  public scrollableChildren = computed(() => this.allScrollableChildren().filter((c) => !isScrollableChildIgnored(c)));

  private activeChildren = signal<ScrollableActiveChildRef[]>([]);

  private initialActiveChildScrollPosition = computed(() => this.measureActiveChildScrollPosition());

  private hasUserTakenOverScroll = toSignal(
    merge(
      ...(['wheel', 'pointerdown', 'touchstart', 'keydown'] as const).map((type) =>
        fromEvent(this.hostElement, type, { passive: true }),
      ),
    ).pipe(
      take(1),
      map(() => true),
    ),
    { initialValue: false },
  );

  private pin: { offset: number } | null = null;
  private hasLeftPinnedOffset = false;

  /** @internal */
  public scrollObserverRef = signal<ScrollObserverDirective | null>(null);

  public containerScrollState = signalElementScrollState(this.scrollContainerRef, {
    mutations: { childList: true, subtree: true, attributeFilter: ['class', 'hidden'] },
    initialScrollPosition: this.initialActiveChildScrollPosition,
  });

  private containerScrolls = toSignal(
    toObservable(this.scrollContainerRef).pipe(
      // eslint-disable-next-line ethlete/prefer-scroll-state
      switchMap((ref) => (ref ? fromEvent(ref.nativeElement, 'scroll', { passive: true }) : EMPTY)),
    ),
  );

  private scrollEdges = computed(() => this.measureScrollEdges());

  public isAtStart = computed(() => this.scrollEdges().start);
  public isAtEnd = computed(() => this.scrollEdges().end);

  private isOverflowMeasured = signal(false);

  public canScroll = computed(
    () =>
      this.isOverflowMeasured() &&
      this.scrollableChildren().length > 0 &&
      (this.direction() === 'horizontal'
        ? this.containerScrollState().canScrollHorizontally
        : this.containerScrollState().canScrollVertically),
  );

  public childIntersections = signalElementIntersection(this.scrollableChildren, {
    root: this.scrollContainerRef,
    threshold: ELEMENT_INTERSECTION_THRESHOLD,
    enabled: this.childIntersectionsActivated,
  });

  public scrollableDimensions = signalElementDimensions(this.scrollContainerRef);

  /** @internal */
  public loadingTemplateRef = signal<ScrollableLoadingTemplateRef | null>(null);

  public loadingTemplate = this.loadingTemplateRef.asReadonly();

  /** @internal */
  public masksDirective = signal<unknown | null>(null);

  /** @internal */
  public maskHoles = signal<readonly ScrollableMaskHoleRef[]>([]);
  /** @internal */
  public snapDirective = signal<unknown | null>(null);
  /**
   * @internal Where a snapped child comes to rest, or `null` when nothing is snapping. Set by
   * `etScrollableSnap`.
   */
  public activeSnapOrigin = signal<ScrollableScrollOrigin | null>(null);

  /** @internal Whether a cursor drag is moving the track right now. Set by `etScrollableDrag`. */
  public isCursorDragging = signal(false);

  /**
   * @internal The scroll velocity (px/ms) the last cursor drag was released with, current by the time
   * `isCursorDragging` turns false. Set by `etScrollableDrag`.
   */
  public cursorDragReleaseVelocity = signal<CursorDragScrollVelocity>({ x: 0, y: 0 });

  private stepInFlight = useScrollStepInFlight();

  private snapSuspensions = signal(0);

  /** @internal */
  public isSnapSuspended = computed(() => this.snapSuspensions() > 0);

  private registeredChrome = signal<readonly ScrollableChrome[]>([]);

  /** @internal */
  public activeChrome = computed<readonly ResolvedScrollableChrome[]>(() =>
    this.registeredChrome()
      .filter((chrome) => chrome.enabled?.() ?? true)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((chrome) => ({
        key: chrome.key,
        slot: typeof chrome.slot === 'function' ? chrome.slot() : chrome.slot,
        component: chrome.component,
        inputs: chrome.inputs?.() ?? {},
        injector: chrome.injector,
      })),
  );

  /** @internal */
  public hostAttributeBindings = signalHostAttributes({
    'item-size': this.itemSize,
    direction: this.direction,
    'render-scrollbars': this.renderScrollbars,
    snap: computed(() => (this.activeSnapOrigin() === null ? null : '')),
    'snap-origin': this.activeSnapOrigin,
    'snap-suspended': computed(() => (this.isSnapSuspended() ? '' : null)),
  });

  /** @internal */
  public hostClassBindings = signalHostClasses({
    'et-scrollable--masked': computed(() => !!this.masksDirective()),
    'et-scrollable--can-scroll': this.canScroll,
    'et-scrollable--is-at-start': this.isAtStart,
    'et-scrollable--is-at-end': this.isAtEnd,
  });

  private measuredScrollbarSize = signal(0);
  private measuredGap = signal<string | null>(null);
  private measuredPadding = signal(NO_INSETS, { equal: (a, b) => a.start === b.start && a.end === b.end });

  /** @internal */
  public scrollbarSize = this.measuredScrollbarSize.asReadonly();

  public gapValue = this.measuredGap.asReadonly();

  private trackCount = signal(1);

  /** @internal */
  public hostStyleBindings = signalHostStyles({
    '--item-count': computed(() => this.scrollableChildren().length),
    '--item-gap': this.gapValue,
    '--_et-scrollable-track-count': this.trackCount,
    // `scrollMargin` has to reach the CSS snap positions too, or a snapped child would come to rest
    // somewhere a programmatic `scrollToElement` would not put it.
    '--_et-scrollable-scroll-margin': computed(() => `${this.scrollMargin()}px`),
    '--_et-scrollable-padding-start': computed(() => `${this.measuredPadding().start}px`),
    '--_et-scrollable-padding-end': computed(() => `${this.measuredPadding().end}px`),
    '--_et-scrollable-scrollbar-size': computed(() => `${this.scrollbarSize()}px`),
  });

  constructor() {
    mountEasingTokens();
    this.measureTrackAfterRender();
    this.keepActiveChildPinnedOnLayoutChange();
    this.trackScrollsAwayFromPinnedOffset();
    if (ngDevMode) {
      afterNextRender(() => {
        if (!this.scrollContainerRef()) {
          throw new RuntimeError(
            SCROLLABLE_ERROR_CODES.MISSING_SCROLL_CONTAINER,
            '[ScrollableDirective] No scroll container registered. ' +
              'Use the default <et-scrollable> component; headless [etScrollable] does not provide a scroll container.',
            { element: this.hostElement },
          );
        }
      });
    }
  }

  /**
   * Contribute a component to the scrollable's own DOM. Call once, from an opt-in feature's constructor -
   * see {@link ScrollableChrome}.
   */
  public registerChrome(chrome: ScrollableChrome) {
    this.registeredChrome.update((entries) => [...entries, chrome]);
  }

  /**
   * Register a child as the one to open the track on. Registration order is DOM order, and the first
   * registered child whose `isActiveChildEnabled` reads `true` wins. The track re-pins that child whenever
   * its own or the track's layout changes, until the user scrolls, clicks, touches or types in it.
   *
   * @internal
   */
  public registerActiveChild(child: ScrollableActiveChildRef) {
    this.activeChildren.update((children) => [...children, child]);
  }

  /** @internal */
  public unregisterActiveChild(child: ScrollableActiveChildRef) {
    this.activeChildren.update((children) => children.filter((c) => c !== child));
  }

  /** @internal */
  public registerMaskHole(hole: ScrollableMaskHoleRef) {
    this.maskHoles.update((holes) => (holes.includes(hole) ? holes : [...holes, hole]));
  }

  /** @internal */
  public unregisterMaskHole(hole: ScrollableMaskHoleRef) {
    this.maskHoles.update((holes) => holes.filter((h) => h !== hole));
  }

  public activateChildIntersections() {
    this.childIntersectionsActivated.set(true);
  }

  /**
   * Hold CSS snap off until the returned function is called.
   *
   * `scroll-snap-type: mandatory` does not merely influence where a scroll comes to rest - it overrules a
   * programmatic offset outright, and silently. Any code that means a specific offset therefore has to take
   * snapping off the table while it writes one.
   *
   * Ref-counted: two of them can overlap, and whichever finishes first must not hand snapping back to the
   * other.
   *
   * @internal
   */
  public suspendSnap() {
    this.snapSuspensions.update((count) => count + 1);

    let hasReleased = false;

    return () => {
      if (hasReleased) return;

      hasReleased = true;
      this.snapSuspensions.update((count) => Math.max(0, count - 1));
    };
  }

  /**
   * Write a scroll offset that CSS snap cannot overrule - see {@link suspendSnap}.
   *
   * @internal
   */
  public scrollToOffsetUnsnapped(options: ScrollToOptions) {
    const scrollElement = this.scrollContainerRef()?.nativeElement;

    if (!scrollElement) return;

    const release = this.suspendSnap();
    const inlineSnapType = scrollElement.style.scrollSnapType;

    // The `snap-suspended` attribute only reaches the DOM with the next change detection - after this scroll,
    // which mandatory snapping would otherwise pull onto the nearest child.
    this.renderer.setStyle(scrollElement, { scrollSnapType: 'none' });
    scrollElement.scroll({ ...options, behavior: 'instant' });

    requestAnimationFrame(() => {
      this.renderer.setStyle(scrollElement, { scrollSnapType: inlineSnapType || null });
      release();
    });
  }

  public scrollOneContainerSize(scrollDirection: 'start' | 'end') {
    const scrollElement = this.scrollContainerRef()?.nativeElement;
    if (!scrollElement) return;

    const snap = this.snapDirective();

    if (snap) {
      const target = getScrollContainerTarget(
        this.measureStepOrigin(scrollElement, scrollDirection).entries,
        scrollDirection,
      );
      if (target) this.stepToElement(target, scrollDirection);
    } else {
      const isHorizontal = this.direction() === 'horizontal';
      const dimensions = this.scrollableDimensions().client;
      const scrollableSize = isHorizontal ? (dimensions?.width ?? 0) : (dimensions?.height ?? 0);
      const currentScroll = isHorizontal ? scrollElement.scrollLeft : scrollElement.scrollTop;
      const isRtl = isHorizontal && getComputedStyle(scrollElement).direction === 'rtl';
      const towardEnd = scrollDirection === 'start' ? -scrollableSize : scrollableSize;
      const offset =
        (this.stepInFlight.offsetTowards(scrollDirection) ?? currentScroll) + (isRtl ? -towardEnd : towardEnd);

      this.startStep(scrollElement, { direction: scrollDirection, offset });
      scrollElement.scrollTo({ [isHorizontal ? 'left' : 'top']: offset, behavior: 'smooth' });
    }
  }

  public scrollOneItemSize(scrollDirection: 'start' | 'end') {
    const allIntersections = this.childIntersections();
    const scrollElement = this.scrollContainerRef()?.nativeElement;

    if (!allIntersections.length || !scrollElement) return;

    const origin = this.measureStepOrigin(scrollElement, scrollDirection);
    const target = getScrollItemTarget(
      origin.entries,
      origin.container,
      scrollDirection,
      this.scrollOrigin(),
      this.direction(),
    );

    if (!target) {
      this.scrollToEdge(scrollDirection);

      return;
    }

    this.stepToElement(target, scrollDirection);
  }

  public getElementScrollCoordinates(
    options: Omit<ScrollToElementOptions, 'container'> & { ignoreForcedOrigin?: boolean },
  ) {
    const scrollElement = this.scrollContainerRef()?.nativeElement;
    const forcedOrigin = this.scrollOrigin();
    const origin = forcedOrigin === 'auto' || options.ignoreForcedOrigin ? options.origin : forcedOrigin;
    const coordinates = getElementScrollCoordinates({
      container: scrollElement,
      direction: this.direction() === 'horizontal' ? 'inline' : 'block',
      ...(this.direction() === 'horizontal'
        ? { scrollInlineMargin: this.scrollMargin() }
        : { scrollBlockMargin: this.scrollMargin() }),
      ...options,
      origin,
    });

    return this.alignWithSnapInsets(coordinates, origin);
  }

  public scrollToElement(options: Omit<ScrollToElementOptions, 'container'> & { ignoreForcedOrigin?: boolean }) {
    this.stepInFlight.clear();

    const scrollElement = this.scrollContainerRef()?.nativeElement;
    if (!scrollElement) return;

    const coordinates = this.getElementScrollCoordinates(options);
    const target = this.direction() === 'horizontal' ? coordinates.left : coordinates.top;

    if (target !== undefined && !isSameOffset(target, this.readScrollOffset(scrollElement))) {
      this.hasLeftPinnedOffset = true;
    }

    scrollElement.scroll(coordinates);
  }

  public scrollToElementByIndex(
    options: Omit<ScrollToElementOptions, 'container'> & { index: number; ignoreForcedOrigin?: boolean },
  ) {
    const elements = this.scrollableChildren();
    const element = elements[options.index];
    if (!element) return;

    this.scrollToElement({ element, ...options });
  }

  public scrollToStartDirection() {
    if (this.scrollMode() === 'container') {
      this.scrollOneContainerSize('start');
    } else {
      this.scrollOneItemSize('start');
    }
  }

  public scrollToEndDirection() {
    if (this.scrollMode() === 'container') {
      this.scrollOneContainerSize('end');
    } else {
      this.scrollOneItemSize('end');
    }
  }

  public getActiveChildren() {
    return this.activeChildren.asReadonly();
  }

  public getScrollContainerRef() {
    return this.scrollContainerRef.asReadonly();
  }

  /**
   * @internal The `scroll-padding` native snapping rests the children at, on the physical edges of the scroll
   * axis. Zero while nothing snaps.
   */
  public readSnapInsets(): TrackInsets {
    const scrollElement = this.scrollContainerRef()?.nativeElement;

    if (!scrollElement || this.activeSnapOrigin() === null) return NO_INSETS;

    const style = getComputedStyle(scrollElement);

    return this.direction() === 'horizontal'
      ? {
          start: resolveScrollPadding(style.scrollPaddingLeft, scrollElement.clientWidth),
          end: resolveScrollPadding(style.scrollPaddingRight, scrollElement.clientWidth),
        }
      : {
          start: resolveScrollPadding(style.scrollPaddingTop, scrollElement.clientHeight),
          end: resolveScrollPadding(style.scrollPaddingBottom, scrollElement.clientHeight),
        };
  }

  private measureActiveChildScrollPosition() {
    const firstActive = this.activeChildren().find((child) => child.isActiveChildEnabled());

    if (!firstActive) return null;

    const element = firstActive.elementRef.nativeElement;
    const position =
      this.scrollOrigin() === 'auto' && !this.hasLeftPinnedOffset
        ? this.measureNearestFromTrackStart(element)
        : this.getElementScrollCoordinates({ element });

    // `signalElementScrollState` stops watching once it gets a position, and the coordinates come back
    // offsetless while the track cannot scroll yet - handing those over would spend the one shot on nothing.
    return position.left === undefined && position.top === undefined ? null : position;
  }

  /** Where `nearest` puts the element on a track that has not scrolled yet, whatever its offset is now. */
  private measureNearestFromTrackStart(element: HTMLElement): ScrollToOptions {
    const startAligned = this.getElementScrollCoordinates({ element, origin: 'start' });
    const endAligned = this.getElementScrollCoordinates({ element, origin: 'end' });
    const isHorizontal = this.direction() === 'horizontal';
    const side = isHorizontal ? 'left' : 'top';
    const start = startAligned[side];
    const end = endAligned[side];
    const scrollElement = this.scrollContainerRef()?.nativeElement;

    if (start === undefined || end === undefined || !scrollElement) return startAligned;

    const margin = this.scrollMargin();
    const insets = this.readSnapInsets();
    const elementStart = start + margin + insets.start;
    const elementEnd = end - margin - insets.end;
    const fits = elementStart >= elementEnd;
    const isRtl = isHorizontal && getComputedStyle(scrollElement).direction === 'rtl';
    const isVisibleAtTrackStart = isRtl
      ? elementStart >= -SCROLL_EDGE_TOLERANCE_PX
      : elementEnd <= SCROLL_EDGE_TOLERANCE_PX;

    if (isVisibleAtTrackStart) return { ...startAligned, [side]: 0 };

    return fits === isRtl ? startAligned : endAligned;
  }

  private alignWithSnapInsets(coordinates: ScrollToOptions, origin: ScrollToElementOptions['origin']) {
    if (!origin || origin === 'nearest') return coordinates;

    const { start, end } = this.readSnapInsets();
    const shift = { start: -start, end, center: (end - start) / 2 }[origin];
    const side = this.direction() === 'horizontal' ? 'left' : 'top';

    if (coordinates[side] !== undefined) coordinates[side] += shift;

    return coordinates;
  }

  private readScrollOffset(scrollElement: HTMLElement) {
    return this.direction() === 'horizontal' ? scrollElement.scrollLeft : scrollElement.scrollTop;
  }

  private pinActiveChild() {
    const scrollElement = this.scrollContainerRef()?.nativeElement;
    const position = untracked(() => this.measureActiveChildScrollPosition());

    if (!scrollElement || !position) return;

    if (position.left !== undefined) scrollElement.scrollLeft = position.left;
    if (position.top !== undefined) scrollElement.scrollTop = position.top;

    this.pin = { offset: untracked(() => this.readScrollOffset(scrollElement)) };
  }

  private trackScrollsAwayFromPinnedOffset() {
    toObservable(this.scrollContainerRef)
      .pipe(
        // eslint-disable-next-line ethlete/prefer-scroll-state
        switchMap((ref) => (ref ? fromEvent(ref.nativeElement, 'scroll', { passive: true }) : EMPTY)),
        tap(() => this.checkPinAfterScroll()),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  private checkPinAfterScroll() {
    const scrollElement = this.scrollContainerRef()?.nativeElement;
    const pin = this.pin;

    if (!scrollElement || !pin || this.hasLeftPinnedOffset) return;
    if (isSameOffset(this.readScrollOffset(scrollElement), pin.offset)) return;

    // A resize makes the browser clamp or re-snap the track, and that scroll event can come before the resize
    // observer of the same frame. The next frame tells: a scroll the observer did not answer is somebody else's.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (this.pin === pin) this.hasLeftPinnedOffset = true;
      }),
    );
  }

  private keepActiveChildPinnedOnLayoutChange() {
    if (typeof ResizeObserver === 'undefined') return;

    // A font swap or a late label resizes the children without a DOM mutation, and re-pinning inside the
    // observer callback lands before paint, so the track never shows a frame at the stale offset.
    // eslint-disable-next-line ethlete/no-native-observers -- pre-paint timing, see above
    const observer = new ResizeObserver(() => this.pinActiveChild());

    effect(() => {
      const container = this.scrollContainerRef()?.nativeElement;
      const children = this.scrollableChildren();
      const isPinned = !this.hasUserTakenOverScroll();

      untracked(() => {
        observer.disconnect();

        if (!container || !isPinned) return;

        observer.observe(container);
        children.forEach((child) => observer.observe(child));
      });
    });

    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  private scrollToEdge(edge: 'start' | 'end') {
    const scrollElement = this.scrollContainerRef()?.nativeElement;
    if (!scrollElement) return;

    const isHorizontal = this.direction() === 'horizontal';
    const isRtl = isHorizontal && getComputedStyle(scrollElement).direction === 'rtl';
    const extent = isHorizontal ? scrollElement.scrollWidth : scrollElement.scrollHeight;
    const offset = edge === 'start' ? 0 : isRtl ? -extent : extent;

    this.startStep(scrollElement, { direction: edge, offset });
    scrollElement.scrollTo({ [isHorizontal ? 'left' : 'top']: offset, behavior: 'smooth' });
  }

  private startStep(scrollElement: HTMLElement, step: { direction: 'start' | 'end'; offset: number }) {
    const { direction, offset } = step;
    const isHorizontal = this.direction() === 'horizontal';
    const maxOffset = isHorizontal
      ? scrollElement.scrollWidth - scrollElement.clientWidth
      : scrollElement.scrollHeight - scrollElement.clientHeight;
    const isRtl = isHorizontal && getComputedStyle(scrollElement).direction === 'rtl';

    this.hasLeftPinnedOffset = true;
    this.stepInFlight.start({
      container: scrollElement,
      direction,
      offset: Math.min(Math.max(offset, isRtl ? -maxOffset : 0), isRtl ? 0 : maxOffset),
    });
  }

  private stepToElement(stepTarget: StepTarget, direction: 'start' | 'end') {
    const scrollElement = this.scrollContainerRef()?.nativeElement;
    if (!scrollElement) return;

    const target = this.nextSnapPosition(stepTarget, direction) ?? stepTarget;
    const offset = this.readStepOffset(target);

    this.scrollToElement(target);

    if (offset !== undefined) this.startStep(scrollElement, { direction, offset });
  }

  private readStepOffset(target: StepTarget) {
    const { left, top } = this.getElementScrollCoordinates(target);

    return this.direction() === 'horizontal' ? left : top;
  }

  /**
   * On an inset track, native snapping pulls a step that ends between two snap positions back to where it began,
   * so the step has to end on one: the closest one ahead that shows the target whole.
   */
  private nextSnapPosition(target: StepTarget, direction: 'start' | 'end'): StepTarget | null {
    const scrollElement = this.scrollContainerRef()?.nativeElement;
    const snapOrigin = this.activeSnapOrigin();
    const { start, end } = this.readSnapInsets();
    const offset = this.readStepOffset(target);

    if (!scrollElement || !target.element || !snapOrigin || (!start && !end) || offset === undefined) return null;

    const isHorizontal = this.direction() === 'horizontal';
    const size = isHorizontal ? 'offsetWidth' : 'offsetHeight';

    if (target.element[size] > scrollElement[size] - start - end) return null;

    const isRtl = isHorizontal && getComputedStyle(scrollElement).direction === 'rtl';
    const ahead = (direction === 'end') !== isRtl ? 1 : -1;
    const logicalOrigin = snapOrigin === 'auto' ? 'start' : snapOrigin;
    const origin = isRtl ? ({ start: 'end', center: 'center', end: 'start' } as const)[logicalOrigin] : logicalOrigin;
    const standing = this.stepInFlight.offsetTowards(direction) ?? this.readScrollOffset(scrollElement);
    const read = (element: HTMLElement | null | undefined, at: 'start' | 'center' | 'end') =>
      this.readStepOffset({ element, origin: at, ignoreForcedOrigin: true }) ?? 0;
    const edges = [read(target.element, 'start'), read(target.element, 'end')];
    let closest = Infinity;
    let next: StepTarget | null = null;

    for (const element of this.scrollableChildren()) {
      const position = read(element, origin);
      const distance = Math.abs(position - offset);

      if (
        (position - standing) * ahead > SCROLL_EDGE_TOLERANCE_PX &&
        position >= Math.min(...edges) &&
        position <= Math.max(...edges) &&
        distance < closest
      ) {
        closest = distance;
        next = { element, origin, ignoreForcedOrigin: true };
      }
    }

    return next;
  }

  /** Where the next step starts from: the resting place of a step still under way in that direction, else what is visible now. */
  private measureStepOrigin(scrollElement: HTMLElement, direction: 'start' | 'end') {
    const offset = this.stepInFlight.offsetTowards(direction);

    if (offset === null) return { entries: this.childIntersections(), container: scrollElement };

    const isHorizontal = this.direction() === 'horizontal';
    const rect = scrollElement.getBoundingClientRect();

    return projectScrollStep({
      children: this.scrollableChildren(),
      container: scrollElement,
      travel: offset - (isHorizontal ? scrollElement.scrollLeft : scrollElement.scrollTop),
      scale: isHorizontal
        ? renderedScale(rect.width, scrollElement.offsetWidth)
        : renderedScale(rect.height, scrollElement.offsetHeight),
      isHorizontal,
    });
  }

  // A size read while views are drawn, outside `earlyRead`, forces one layout per scrollable.
  private measureTrackAfterRender() {
    afterRenderEffect({
      earlyRead: () => ({
        isOverflowMeasured: !!this.containerScrollState().elementDimensions.client,
        ...this.measureGapAndPadding(),
        trackCount: this.measureTrackCount(),
        scrollbarSize: this.measureScrollbarSize(),
      }),
      write: (measured) => {
        const { isOverflowMeasured, gap, padding, trackCount, scrollbarSize } = measured();
        if (isOverflowMeasured) this.isOverflowMeasured.set(true);
        this.measuredGap.set(gap);
        this.measuredPadding.set(padding);
        this.trackCount.set(trackCount);
        this.measuredScrollbarSize.set(scrollbarSize);
      },
    });
  }

  private measureGapAndPadding(): { gap: string | null; padding: TrackInsets } {
    this.scrollableDimensions();

    const scrollable = this.scrollContainerRef()?.nativeElement;
    const style = scrollable?.ownerDocument.defaultView?.getComputedStyle?.(scrollable);
    if (!style) return { gap: null, padding: NO_INSETS };

    return {
      gap: style.gap === 'normal' ? '0px' : style.gap,
      padding:
        this.direction() === 'horizontal'
          ? { start: parseFloat(style.paddingInlineStart) || 0, end: parseFloat(style.paddingInlineEnd) || 0 }
          : { start: parseFloat(style.paddingBlockStart) || 0, end: parseFloat(style.paddingBlockEnd) || 0 },
    };
  }

  private measureScrollbarSize() {
    const { offset, client } = this.scrollableDimensions();
    const scrollable = this.scrollContainerRef()?.nativeElement;
    if (!scrollable || !offset || !client) return 0;

    const computedStyle = scrollable.ownerDocument.defaultView?.getComputedStyle?.(scrollable);
    if (!computedStyle) return 0;

    const border = (side: 'Top' | 'Right' | 'Bottom' | 'Left') => parseFloat(computedStyle[`border${side}Width`]) || 0;
    const size =
      this.direction() === 'vertical'
        ? offset.width - client.width - border('Left') - border('Right')
        : offset.height - client.height - border('Top') - border('Bottom');

    return Math.max(0, Math.round(size));
  }

  private measureTrackCount() {
    this.containerScrolls();
    this.containerScrollState();

    const childCount = Math.max(1, this.allScrollableChildren().length - SENTINEL_COUNT);
    const scrollElement = this.scrollContainerRef()?.nativeElement;
    const computedStyle = scrollElement?.ownerDocument.defaultView?.getComputedStyle?.(scrollElement);
    if (!computedStyle) return childCount;

    const tracks =
      this.direction() === 'horizontal' ? computedStyle.gridTemplateColumns : computedStyle.gridTemplateRows;
    const trackCount = tracks?.match(/[\d.]+px/g)?.length;

    return trackCount || childCount;
  }

  private measureScrollEdges() {
    const hasScrolled = !!this.containerScrolls();
    const observer = this.scrollObserverRef();
    const start = observer?.isAtStart() ?? false;
    const end = observer?.isAtEnd() ?? false;
    const scrollElement = this.scrollContainerRef()?.nativeElement;
    if (!scrollElement || (!hasScrolled && !start && !end)) return { start, end };

    const isHorizontal = this.direction() === 'horizontal';
    const isRtl =
      isHorizontal && scrollElement.ownerDocument.defaultView?.getComputedStyle?.(scrollElement).direction === 'rtl';
    const offset = isHorizontal ? scrollElement.scrollLeft * (isRtl ? -1 : 1) : scrollElement.scrollTop;
    const maxOffset = isHorizontal
      ? scrollElement.scrollWidth - scrollElement.clientWidth
      : scrollElement.scrollHeight - scrollElement.clientHeight;

    // Inside the scroll range, a sentinel can intersect while there is still padding to scroll.
    // Beyond the range, elastic scrolling can move the sentinel out of the viewport.
    return {
      start: offset < 0 || (start && offset <= SCROLL_EDGE_TOLERANCE_PX),
      end: offset > maxOffset || (end && offset >= maxOffset - SCROLL_EDGE_TOLERANCE_PX),
    };
  }
}

export type ScrollableActiveChildRef = {
  elementRef: ElementRef<HTMLElement>;
  isActiveChildEnabled: Signal<boolean>;
};

export type ScrollableLoadingTemplateRef = {
  templateRef: TemplateRef<unknown>;
  repeat: Signal<unknown[]>;
};
