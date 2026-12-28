import { filter, map, merge, Observable, scan, take, withLatestFrom } from 'rxjs';
import { isClockBusy } from './page-clock';

const nativeSetTimeout = globalThis.setTimeout.bind(globalThis);
const nativeClearTimeout = globalThis.clearTimeout.bind(globalThis);
const nativeRequestFrame = globalThis.requestAnimationFrame.bind(globalThis);
const nativeCancelFrame = globalThis.cancelAnimationFrame.bind(globalThis);

/** When each timer started on the canvas runs for the first time; idle callbacks run as soon as the page has nothing to do. */
const dueTimes = new Map<string, number>();

const REST_FRAMES = 2;

type TimerArgs = [run: (...args: unknown[]) => void, ...rest: unknown[]];

/** From here on the canvas knows which timers its pages still wait for, also those of `@defer` and of the SDK. */
export const watchPageTimers = () => {
  const { setTimeout, clearTimeout, setInterval, clearInterval, requestIdleCallback, cancelIdleCallback } = globalThis;
  const watched = (kind: 'timer' | 'idle', start: (...args: TimerArgs) => number) => {
    return (...[run, ...rest]: TimerArgs) => {
      const id = start(
        (...given) => {
          dueTimes.delete(`${kind}${id}`);
          run(...given);
        },
        ...rest,
      );
      dueTimes.set(`${kind}${id}`, performance.now() + (kind === 'timer' ? Number(rest[0] ?? 0) : 0));

      return id;
    };
  };
  const cleared = (kind: 'timer' | 'idle', stop: (id: number) => void) => (id: number) => {
    dueTimes.delete(`${kind}${id}`);
    stop(id);
  };
  Object.assign(globalThis, {
    setTimeout: watched('timer', setTimeout.bind(globalThis) as never),
    setInterval: watched('timer', setInterval.bind(globalThis) as never),
    clearTimeout: cleared('timer', clearTimeout.bind(globalThis)),
    clearInterval: cleared('timer', clearInterval.bind(globalThis)),
    requestIdleCallback: watched('idle', requestIdleCallback.bind(globalThis) as never),
    cancelIdleCallback: cleared('idle', cancelIdleCallback.bind(globalThis)),
  });
};

/** A timer of the canvas itself, which no page waits for. */
export const canvasTimer$ = (ms: number) =>
  new Observable<void>((subscriber) => {
    const id = nativeSetTimeout(() => {
      subscriber.next();
      subscriber.complete();
    }, ms);

    return () => nativeClearTimeout(id);
  });

/** The frames of the canvas itself: `animationFrames()` started in the time of a page would run on the clock of that page and keep it busy. */
const canvasFrames$ = new Observable<void>((subscriber) => {
  const run = () => {
    id = nativeRequestFrame(run);
    subscriber.next();
  };
  let id = nativeRequestFrame(run);

  return () => nativeCancelFrame(id);
});

const isPageAtRest = (host: HTMLElement, until: number) =>
  !isClockBusy(host) &&
  ![...dueTimes.values()].some((due) => due <= until) &&
  host.ownerDocument.fonts.status === 'loaded' &&
  // eslint-disable-next-line ethlete/no-dom-query -- the pictures stand in the agent's own markup; no Angular query sees them
  ![...host.querySelectorAll('img')].some(({ complete, loading }) => !complete && loading !== 'lazy') &&
  !host
    .getAnimations({ subtree: true })
    .some(({ playState, effect }) => playState === 'running' && Number(effect?.getComputedTiming().endTime) < Infinity);

/** Emits once the page under `host` has nothing left that could still change it: no timer due, no picture, font or motion under way; after `limitMs` at the latest. */
export const pageRest$ = (
  host: () => HTMLElement,
  { limitMs, isDrawn, isStable$ }: { limitMs: number; isDrawn: () => boolean; isStable$: Observable<boolean> },
) => {
  const until = performance.now() + limitMs;

  return merge(
    canvasTimer$(limitMs),
    canvasFrames$.pipe(
      withLatestFrom(isStable$),
      map(([, isStable]) => isDrawn() && isStable && isPageAtRest(host(), until)),
      scan((frames, isAtRest) => (isAtRest ? frames + 1 : 0), 0),
      filter((frames) => frames >= REST_FRAMES),
      map(() => undefined),
    ),
  ).pipe(take(1));
};
