import { DestroyRef, Directive, booleanAttribute, computed, effect, inject, input, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ScrollSnapTarget, ScrollToElementOptions, getScrollSnapTarget } from '@ethlete/core';
import { fromEvent, merge, take, tap, timer } from 'rxjs';
import { renderedScale } from './internals/rendered-scale';
import {
  NO_INSETS,
  SCROLL_EDGE_TOLERANCE_PX,
  ScrollableDirective,
  StepTarget,
  TrackInsets,
} from './scrollable.directive';
import { ScrollableScrollOrigin } from './scrollable.types';

/**
 * How long to wait for a settling glide to arrive before handing snapping back regardless - for browsers
 * without `scrollend` (Safari before 18.2), and for a glide the reader interrupts.
 */
const SETTLE_TIMEOUT = 700;

/** The release speed (px/ms) above which a mouse drag counts as a flick and carries on to the next child. */
const FLICK_VELOCITY = 0.5;

const resolveScrollPadding = (value: string, size: number) => {
  const length = parseFloat(value) || 0;

  return value?.endsWith('%') ? (length / 100) * size : length;
};

type SnapNeighbours = Record<'forward' | 'backward', ScrollSnapTarget>;

/**
 * Makes the track come to rest on a child rather than wherever the gesture ran out.
 *
 * The snapping is **native CSS scroll snap** - `scroll-snap-type` on the container, `scroll-snap-align` on the
 * children, driven by the attributes this directive puts on the scrollable.
 *
 * Opt-in, applied on the `<et-scrollable>` itself. Ships in `SCROLLABLE_DRAG_IMPORTS`.
 */
@Directive({
  selector: '[etScrollableSnap]',
})
export class ScrollableSnapDirective {
  private scrollable = inject(ScrollableDirective);
  private destroyRef = inject(DestroyRef);

  public enabled = input(true, { transform: booleanAttribute, alias: 'etScrollableSnap' });
  public snapOrigin = input<ScrollableScrollOrigin>('auto');

  constructor() {
    // The intersections stay on: `scrollMode="container"` asks the scrollable to page by whole viewports, and
    // which child that lands on is read off them - as is the drag settle below.
    this.scrollable.activateChildIntersections();
    this.scrollable.snapDirective.set(this);

    // eslint-disable-next-line ethlete/prefer-linked-signal
    effect(() => this.scrollable.activeSnapOrigin.set(this.enabled() ? this.snapOrigin() : null));

    this.settleCursorDrags();

    this.destroyRef.onDestroy(() => {
      this.scrollable.activeSnapOrigin.set(null);
      this.scrollable.snapDirective.set(null);
    });
  }

  /**
   * @internal The `scroll-padding` native snapping rests the children at, on the physical edges of the scroll
   * axis. Zero while nothing snaps.
   */
  public readSnapInsets(): TrackInsets {
    const scrollElement = this.scrollable.getScrollContainerRef()()?.nativeElement;

    if (!scrollElement || this.scrollable.activeSnapOrigin() === null) return NO_INSETS;

    const style = getComputedStyle(scrollElement);

    return this.scrollable.direction() === 'horizontal'
      ? {
          start: resolveScrollPadding(style.scrollPaddingLeft, scrollElement.clientWidth),
          end: resolveScrollPadding(style.scrollPaddingRight, scrollElement.clientWidth),
        }
      : {
          start: resolveScrollPadding(style.scrollPaddingTop, scrollElement.clientHeight),
          end: resolveScrollPadding(style.scrollPaddingBottom, scrollElement.clientHeight),
        };
  }

  /** @internal */
  public alignWithSnapInsets(coordinates: ScrollToOptions, origin: ScrollToElementOptions['origin']) {
    if (!origin || origin === 'nearest') return coordinates;

    const { start, end } = this.readSnapInsets();
    const shift = { start: -start, end, center: (end - start) / 2 }[origin];
    const side = this.scrollable.direction() === 'horizontal' ? 'left' : 'top';

    if (coordinates[side] !== undefined) coordinates[side] += shift;

    return coordinates;
  }

  /**
   * @internal Native snapping pulls a step that ends between two snap positions back to where it began or past the
   * target, so the step has to end on one: the closest one ahead that shows the target whole.
   */
  public nextSnapPosition(target: StepTarget, direction: 'start' | 'end'): StepTarget | null {
    const scrollElement = this.scrollable.getScrollContainerRef()()?.nativeElement;
    const snapOrigin = this.scrollable.activeSnapOrigin();
    const { start, end } = this.readSnapInsets();
    const offset = this.scrollable.readStepOffset(target);

    if (!scrollElement || !target.element || !snapOrigin || offset === undefined) return null;

    const isHorizontal = this.scrollable.direction() === 'horizontal';
    const size = isHorizontal ? 'offsetWidth' : 'offsetHeight';

    if (target.element[size] > scrollElement[size] - start - end) return null;

    const isRtl = isHorizontal && getComputedStyle(scrollElement).direction === 'rtl';
    const ahead = (direction === 'end') !== isRtl ? 1 : -1;
    const logicalOrigin = snapOrigin === 'auto' ? 'start' : snapOrigin;
    const origin = isRtl ? ({ start: 'end', center: 'center', end: 'start' } as const)[logicalOrigin] : logicalOrigin;
    const standing =
      this.scrollable.stepInFlight.offsetTowards(direction) ?? this.scrollable.readScrollOffset(scrollElement);
    const read = (element: HTMLElement | null | undefined, at: 'start' | 'center' | 'end') =>
      this.scrollable.readStepOffset({ element, origin: at, ignoreForcedOrigin: true }) ?? 0;
    const edges = [read(target.element, 'start'), read(target.element, 'end')];
    let closest = Infinity;
    let next: StepTarget | null = null;

    for (const element of this.scrollable.scrollableChildren()) {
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

  /**
   * A mouse drag is the one gesture the platform gives no momentum to, so native snap has nothing to
   * decelerate into: letting go of the button would hard-cut the track to the nearest child (a 120px jump in
   * a single frame, measured). This glides there instead - once, on release.
   *
   * Snapping is held off for the whole drag rather than acquired on release, so there is never a frame where
   * the browser could snap the offset the drag is still writing, and never an ordering question between this
   * and the drag's own bookkeeping.
   */
  private settleCursorDrags() {
    const isDragging = computed(() => this.enabled() && this.scrollable.isCursorDragging());

    let releaseSnap: (() => void) | null = null;
    let startNeighbours: SnapNeighbours = { forward: null, backward: null };

    effect(() => {
      const dragging = isDragging();

      untracked(() => {
        if (dragging) {
          if (!releaseSnap) {
            startNeighbours = {
              forward: this.snapTarget(this.scrollable.scrollableChildren(), 'forward'),
              backward: this.snapTarget(this.scrollable.scrollableChildren(), 'backward'),
            };
            releaseSnap = this.scrollable.suspendSnap();
          }

          return;
        }

        if (!releaseSnap) return;

        const release = releaseSnap;
        releaseSnap = null;

        this.glideToRestingChild(release, startNeighbours);
      });
    });

    this.destroyRef.onDestroy(() => releaseSnap?.());
  }

  private glideToRestingChild(release: () => void, startNeighbours: SnapNeighbours) {
    const scrollElement = this.scrollable.getScrollContainerRef()()?.nativeElement;
    const direction = this.scrollable.direction();
    const velocity = this.scrollable.cursorDragReleaseVelocity()[direction === 'horizontal' ? 'x' : 'y'];
    const towards = velocity > FLICK_VELOCITY ? 'forward' : velocity < -FLICK_VELOCITY ? 'backward' : undefined;
    const candidates = this.scrollable
      .childIntersections()
      .filter((intersection) => intersection.intersectionRatio > 0)
      .map((intersection) => intersection.target as HTMLElement);
    const flickTarget = towards ? this.snapTarget(candidates, towards) : null;
    const target =
      flickTarget && towards && flickTarget.element === startNeighbours[towards]?.element
        ? flickTarget
        : this.snapTarget(candidates);

    if (!scrollElement || !target) {
      release();

      return;
    }

    this.scrollable.scrollToElement({
      element: target.element,
      origin: target.origin,
      ignoreForcedOrigin: true,
    });

    merge(
      fromEvent(scrollElement, 'scrollend'),
      fromEvent(scrollElement, 'pointerdown', { passive: true }),
      timer(SETTLE_TIMEOUT),
    )
      .pipe(take(1), tap(release), takeUntilDestroyed(this.destroyRef))
      .subscribe();
  }

  private snapTarget(candidates: HTMLElement[], towards?: 'forward' | 'backward'): ScrollSnapTarget {
    const scrollElement = this.scrollable.getScrollContainerRef()()?.nativeElement;

    if (!scrollElement) return null;

    return getScrollSnapTarget(
      candidates,
      this.snapport(scrollElement),
      this.scrollable.direction(),
      this.snapOrigin(),
      this.scrollable.scrollMargin(),
      towards,
    );
  }

  private snapport(scrollElement: HTMLElement) {
    const { start, end } = this.readSnapInsets();

    if (!start && !end) return scrollElement;

    const rect = scrollElement.getBoundingClientRect();
    const isHorizontal = this.scrollable.direction() === 'horizontal';
    const scale = isHorizontal
      ? renderedScale(rect.width, scrollElement.offsetWidth)
      : renderedScale(rect.height, scrollElement.offsetHeight);
    const inset = start * scale;
    const taken = (start + end) * scale;
    const box = isHorizontal
      ? new DOMRect(rect.left + inset, rect.top, rect.width - taken, rect.height)
      : new DOMRect(rect.left, rect.top + inset, rect.width, rect.height - taken);

    return { getBoundingClientRect: () => box } as HTMLElement;
  }
}
