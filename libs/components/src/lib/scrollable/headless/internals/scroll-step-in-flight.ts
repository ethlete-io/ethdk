import { computed, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { debounceTime, fromEvent, map, merge, of, startWith, switchMap } from 'rxjs';

const SCROLL_IDLE_MS = 150;

type ScrollStepDirection = 'start' | 'end';

type ScrollStep = { container: HTMLElement; offset: number; direction: ScrollStepDirection };

/** Remembers where a smooth scroll step is heading until it arrives or the user takes over. */
export const useScrollStepInFlight = () => {
  const step = signal<ScrollStep | null>(null);

  const landed = toSignal(
    toObservable(step).pipe(
      switchMap((current) => {
        if (!current) return of(null);

        const takeOver$ = merge(
          ...(['wheel', 'pointerdown', 'touchstart', 'keydown'] as const).map((type) =>
            fromEvent(current.container, type, { passive: true }),
          ),
        );
        // eslint-disable-next-line ethlete/prefer-scroll-state
        const idle$ = fromEvent(current.container, 'scroll', { passive: true }).pipe(
          startWith(null),
          debounceTime(SCROLL_IDLE_MS),
        );

        return merge(takeOver$, idle$).pipe(map(() => current));
      }),
      takeUntilDestroyed(),
    ),
    { initialValue: null },
  );

  const inFlight = computed(() => {
    const current = step();

    return current && landed() !== current ? current : null;
  });

  return {
    offsetTowards: (direction: ScrollStepDirection) => {
      const current = inFlight();

      return current?.direction === direction ? current.offset : null;
    },
    start: (next: ScrollStep) => step.set(next),
    clear: () => step.set(null),
  };
};

/** The children and the container as they will lie once the container rests `travel` layout pixels further on. */
export const projectScrollStep = (options: {
  children: HTMLElement[];
  container: HTMLElement;
  travel: number;
  scale: number;
  isHorizontal: boolean;
}) => {
  const { children, container, travel, scale, isHorizontal } = options;
  const rect = container.getBoundingClientRect();
  const shift = travel * scale;
  const shifted = new DOMRect(
    rect.left + (isHorizontal ? shift : 0),
    rect.top + (isHorizontal ? 0 : shift),
    rect.width,
    rect.height,
  );

  const entries = children.map((target) => {
    const child = target.getBoundingClientRect();
    const start = isHorizontal ? child.left : child.top;
    const end = isHorizontal ? child.right : child.bottom;
    const viewStart = isHorizontal ? shifted.left : shifted.top;
    const viewEnd = isHorizontal ? shifted.right : shifted.bottom;
    const visible = Math.max(0, Math.min(end, viewEnd) - Math.max(start, viewStart));

    return {
      target,
      intersectionRatio: end > start ? visible / (end - start) : 0,
    } as unknown as IntersectionObserverEntry;
  });

  return { entries, container: { getBoundingClientRect: () => shifted } as HTMLElement };
};
