import { Subject, fromEvent, merge, takeUntil, tap } from 'rxjs';
import { SwipeEndEvent, SwipeTracker, SwipeUpdateEvent, createSwipeTracker } from '../../../../../../utils';
import { OverlayRef } from '../../overlay-ref';
import { OverlayDragToDismissConfig } from './types';

const isTouchEvent = (event: Event): event is TouchEvent => {
  return event.type[0] === 't';
};

/**
 * @deprecated `@ethlete/cdk` is in maintenance mode. Use the `@ethlete/components` equivalent instead - see https://ethlete-sdk-docs.web.app/cdk/migration, and run `nx g @ethlete/cdk:migrate-from-cdk` to rewrite the mechanical parts. Intent to remove in v6.
 */
export type DragToDismissContext<T, R> = {
  element: HTMLElement;
  overlayRef: OverlayRef<T, R>;
  config: OverlayDragToDismissConfig;
};

/**
 * @deprecated `@ethlete/cdk` is in maintenance mode. Use the `@ethlete/components` equivalent instead - see https://ethlete-sdk-docs.web.app/cdk/migration, and run `nx g @ethlete/cdk:migrate-from-cdk` to rewrite the mechanical parts. Intent to remove in v6.
 */
export type DragToDismissRef = {
  unsubscribe: () => void;
};

const defaultSwipeMoveStyleInterpolator = (
  event: SwipeUpdateEvent,
  config: OverlayDragToDismissConfig,
): Record<string, string> => {
  const { direction } = config;
  const { movementX, movementY } = event;

  if (direction === 'to-bottom') {
    return {
      transform: `translateY(${movementY < 0 ? 0 : movementY}px)`,
    };
  } else if (direction === 'to-top') {
    return {
      transform: `translateY(${movementY > 0 ? 0 : movementY}px)`,
    };
  } else if (direction === 'to-left') {
    return {
      transform: `translateX(${movementX > 0 ? 0 : movementX}px)`,
    };
  } else {
    return {
      transform: `translateX(${movementX < 0 ? 0 : movementX}px)`,
    };
  }
};

const defaultSwipeEndStyleInterpolator = (
  event: SwipeEndEvent,
  config: OverlayDragToDismissConfig,
): {
  transform: string;
  transition: string;
  cleanUp?: { delay: number; fn: (el: HTMLElement) => void };
} | null => {
  const { direction, minDistanceToDismiss = 150, minVelocityToDismiss = 150 } = config;
  const { movementX, movementY, pixelPerSecondX, pixelPerSecondY } = event;

  const cleanUp = {
    delay: 100,
    fn: (el: HTMLElement) => el.style.removeProperty('transition'),
  };

  if (direction === 'to-bottom') {
    if (movementY < minDistanceToDismiss && pixelPerSecondY < minVelocityToDismiss) {
      return {
        transform: `translateY(0)`,
        transition: 'transform 100ms var(--ease-out-1)',
        cleanUp: movementY ? cleanUp : undefined,
      };
    } else {
      return null;
    }
  }
  if (direction === 'to-top') {
    if (movementY > -minDistanceToDismiss && pixelPerSecondY > -minVelocityToDismiss) {
      return {
        transform: `translateY(0)`,
        transition: 'transform 100ms var(--ease-out-1)',
        cleanUp: movementY ? cleanUp : undefined,
      };
    } else {
      return null;
    }
  } else if (direction === 'to-left') {
    if (movementX > -minDistanceToDismiss && pixelPerSecondX > -minVelocityToDismiss) {
      return {
        transform: `translateX(0)`,
        transition: 'transform 100ms var(--ease-out-1)',
        cleanUp: movementX ? cleanUp : undefined,
      };
    } else {
      return null;
    }
  } else {
    if (movementX < minDistanceToDismiss && pixelPerSecondX < minVelocityToDismiss) {
      return {
        transform: `translateX(0)`,
        transition: 'transform 100ms var(--ease-out-1)',
        cleanUp: movementX ? cleanUp : undefined,
      };
    } else {
      return null;
    }
  }
};

type DismissDirection = OverlayDragToDismissConfig['direction'];

type ScrollContainerSnapshot = {
  element: HTMLElement;
  position: number;
  canScrollWithFinger: boolean;
};

const SCROLLING_OVERFLOWS = ['auto', 'scroll', 'overlay'];

const axisOf = (direction: DismissDirection) => (direction === 'to-bottom' || direction === 'to-top' ? 'y' : 'x');

const isScrollContainer = (node: HTMLElement, axis: 'x' | 'y') => {
  const style = getComputedStyle(node);
  const overflow = axis === 'x' ? style.overflowX : style.overflowY;

  if (!SCROLLING_OVERFLOWS.includes(overflow)) return false;

  return axis === 'x' ? node.scrollWidth > node.clientWidth : node.scrollHeight > node.clientHeight;
};

const canScrollWithFinger = (node: HTMLElement, direction: DismissDirection) => {
  if (direction === 'to-bottom') return node.scrollTop > 0.5;
  if (direction === 'to-top') return node.scrollTop < node.scrollHeight - node.clientHeight - 0.5;

  const maxScroll = node.scrollWidth - node.clientWidth;
  const isRtl = getComputedStyle(node).direction === 'rtl';
  const minLeft = isRtl ? -maxScroll : 0;
  const maxLeft = isRtl ? 0 : maxScroll;

  return direction === 'to-right' ? node.scrollLeft > minLeft + 0.5 : node.scrollLeft < maxLeft - 0.5;
};

const snapshotScrollContainers = (target: HTMLElement, boundary: HTMLElement, direction: DismissDirection) => {
  const axis = axisOf(direction);
  const snapshots: ScrollContainerSnapshot[] = [];

  for (let node: HTMLElement | null = target; node; node = node.parentElement) {
    if (isScrollContainer(node, axis)) {
      snapshots.push({
        element: node,
        position: axis === 'x' ? node.scrollLeft : node.scrollTop,
        canScrollWithFinger: canScrollWithFinger(node, direction),
      });
    }

    if (node === boundary || node.tagName.toLowerCase() === 'et-overlay-container') break;
  }

  return snapshots;
};

const gestureMovesScrollContainer = (snapshots: ScrollContainerSnapshot[], direction: DismissDirection) => {
  const axis = axisOf(direction);

  return snapshots.some(
    ({ element, position, canScrollWithFinger }) =>
      canScrollWithFinger || (axis === 'x' ? element.scrollLeft : element.scrollTop) !== position,
  );
};

/**
 * Enables drag-to-dismiss functionality on an overlay element.
 * Returns a cleanup function to disable the feature.
 *
 * @deprecated `@ethlete/cdk` is in maintenance mode. Use the `@ethlete/components` equivalent instead - see https://ethlete-sdk-docs.web.app/cdk/migration, and run `nx g @ethlete/cdk:migrate-from-cdk` to rewrite the mechanical parts. Intent to remove in v6.
 */
export const enableDragToDismiss = <T, R>(context: DragToDismissContext<T, R>): DragToDismissRef => {
  const { element: el, overlayRef, config } = context;
  const stop$ = new Subject<void>();

  let tracker: SwipeTracker | null = null;
  let scrollContainers: ScrollContainerSnapshot[] = [];
  let isSelectionActive = false;
  let savedUserSelect: string | null = null;

  const unlockSelection = () => {
    if (savedUserSelect === null) return;
    document.body.style.userSelect = savedUserSelect;
    savedUserSelect = null;
  };

  const lockSelection = () => {
    if (savedUserSelect !== null) return;
    savedUserSelect = document.body.style.userSelect ?? '';
    document.body.style.userSelect = 'none';
  };

  const cancelDrag = () => {
    unlockSelection();
    el.style.setProperty('transition', 'transform 100ms var(--ease-out-1)');
    el.style.transform =
      config.direction === 'to-bottom' || config.direction === 'to-top' ? 'translateY(0)' : 'translateX(0)';
    tracker = null;

    setTimeout(() => {
      el.style.removeProperty('transition');
      el.style.removeProperty('transform');
    }, 100);
  };

  merge(fromEvent<TouchEvent>(el, 'touchstart'), fromEvent<MouseEvent>(el, 'mousedown'))
    .pipe(
      takeUntil(stop$),
      takeUntil(overlayRef.afterClosed()),
      tap((event) => {
        if (isSelectionActive) return;

        const target = event.target as HTMLElement;
        const tag = target.tagName.toLowerCase();

        if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button' || tag === 'a') return;

        tracker = createSwipeTracker(event);
        scrollContainers = isTouchEvent(event) ? snapshotScrollContainers(target, el, config.direction) : [];
      }),
    )
    .subscribe();

  fromEvent<Event>(document, 'selectionchange')
    .pipe(takeUntil(stop$), takeUntil(overlayRef.afterClosed()))
    .subscribe(() => {
      const selection = document.getSelection();

      if (!selection || !selection.toString().length) {
        isSelectionActive = false;
        return;
      }

      isSelectionActive = true;
      cancelDrag();
    });

  merge(fromEvent<TouchEvent>(el, 'touchmove', { passive: false }), fromEvent<MouseEvent>(el, 'mousemove'))
    .pipe(
      takeUntil(stop$),
      takeUntil(overlayRef.afterClosed()),
      tap((event) => {
        if (tracker === null || isSelectionActive) return;

        if (isTouchEvent(event)) {
          if (gestureMovesScrollContainer(scrollContainers, config.direction)) {
            cancelDrag();
            return;
          }

          event.preventDefault();
        }

        const swipeData = tracker.update(event);

        if (!isTouchEvent(event)) {
          if (savedUserSelect === null) {
            const { movementX, movementY } = swipeData;
            const committed =
              config.direction === 'to-bottom'
                ? movementY >= 8
                : config.direction === 'to-top'
                  ? movementY <= -8
                  : config.direction === 'to-left'
                    ? movementX <= -8
                    : movementX >= 8;
            if (!committed) return;
            lockSelection();
          }
        }

        const css = defaultSwipeMoveStyleInterpolator(swipeData, config);

        Object.entries(css).forEach(([key, value]) => {
          el.style.setProperty(key, value);
        });
      }),
    )
    .subscribe();

  merge(fromEvent<TouchEvent>(el, 'touchend'), fromEvent<MouseEvent>(el, 'mouseup'))
    .pipe(
      takeUntil(stop$),
      takeUntil(overlayRef.afterClosed()),
      tap((event) => {
        const wasMouseDrag = !isTouchEvent(event) && savedUserSelect !== null;
        unlockSelection();

        if (tracker === null || isSelectionActive) return;

        if (!isTouchEvent(event) && !wasMouseDrag) {
          tracker = null;
          return;
        }

        const swipeData = tracker.end();
        tracker = null;
        const css = defaultSwipeEndStyleInterpolator(swipeData, config);

        if (!css) {
          overlayRef._closeOverlayVia('touch');
          return;
        }

        Object.entries(css).forEach(([key, value]) => {
          if (key === 'cleanUp') {
            if (typeof value === 'string' || !value) return;

            setTimeout(() => {
              value.fn(el);
            }, value.delay);

            return;
          }

          el.style.setProperty(key, value as string);
        });
      }),
    )
    .subscribe();

  return {
    unsubscribe: () => {
      unlockSelection();
      stop$.next();
      stop$.complete();
    },
  };
};
