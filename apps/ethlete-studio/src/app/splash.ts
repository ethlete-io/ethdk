import { DOCUMENT, inject, signal } from '@angular/core';
import { defineRootProvider, injectRenderer, toInjectFn } from '@ethlete/core';
import { animationFrameScheduler, fromEvent, last, merge, observeOn, of, switchMap, take, tap, timer } from 'rxjs';

const SPLASH_MAX_MS = 15_000;

const SPLASH_FADE_MS = 500;

const STUDIO_SPLASH_DEF = /* @__PURE__ */ defineRootProvider(() => {
  const document = inject(DOCUMENT);
  const renderer = injectRenderer();
  // eslint-disable-next-line ethlete/no-dom-query -- the splash lives in index.html, outside every component, so it covers the first paint
  const splash = document.getElementById('studio-splash');
  const up = signal(!!splash);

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

  timer(SPLASH_MAX_MS)
    .pipe(tap(() => release()))
    .subscribe();

  return {
    /** True until the first view stands in its final layout, or the cap ran out. */
    shown: up.asReadonly(),
    /** Fades the cover out once; later calls do nothing. */
    release,
  };
});

/** The cover from `index.html` that hides Studio until its first view stands in its final layout. */
export const injectStudioSplash = /* @__PURE__ */ toInjectFn(STUDIO_SPLASH_DEF);
