import { DOCUMENT, inject, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { defineRootProvider, injectRenderer, toInjectFn } from '@ethlete/core';
import {
  NEVER,
  Subject,
  animationFrameScheduler,
  combineLatest,
  fromEvent,
  last,
  merge,
  observeOn,
  of,
  startWith,
  switchMap,
  take,
  tap,
  timer,
} from 'rxjs';

const SPLASH_STALL_MS = 15_000;

const SPLASH_FADE_MS = 500;

const STUDIO_SPLASH_DEF = /* @__PURE__ */ defineRootProvider(() => {
  const document = inject(DOCUMENT);
  const renderer = injectRenderer();
  // eslint-disable-next-line ethlete/no-dom-query -- the splash lives in index.html, outside every component, so it covers the first paint
  const splash = document.getElementById('studio-splash');
  const up = signal(!!splash);
  const progress$ = new Subject<void>();
  const waiting = signal(false);

  const release = () => {
    if (!up()) return;

    up.set(false);

    if (!splash) return;

    // The release comes from the render that reached the final layout: two frames let it paint under the cover.
    of(null, null)
      .pipe(
        observeOn(animationFrameScheduler),
        last(),
        tap(() => renderer.addClass(splash, 'opacity-0')),
        switchMap(() => merge(fromEvent(splash, 'transitionend'), timer(SPLASH_FADE_MS)).pipe(take(1))),
        tap(() => splash.remove()),
      )
      .subscribe();
  };

  combineLatest([progress$.pipe(startWith(undefined)), toObservable(waiting)])
    .pipe(
      switchMap(([, wait]) => (wait ? NEVER : timer(SPLASH_STALL_MS))),
      take(1),
      tap(() => release()),
    )
    .subscribe();

  return {
    /** True until the first view stands in its final layout, or it made no progress for 15 s. */
    shown: up.asReadonly(),
    /** Fades the cover out once; later calls do nothing. */
    release,
    /** Removes the cover at once, without the fade: for a view that is shot as soon as it renders. */
    drop: () => {
      up.set(false);
      splash?.remove();
    },
    /** Restarts the 15 s wait after which the cover lifts with the view still unsettled. */
    progress: () => progress$.next(),
    /** Pauses the 15 s wait while on, e.g. while the server is still answering the first read; off restarts it. */
    wait: (on: boolean) => waiting.set(on),
  };
});

/** The cover from `index.html` that hides Studio until its first view stands in its final layout. */
export const injectStudioSplash = /* @__PURE__ */ toInjectFn(STUDIO_SPLASH_DEF);
