import { isPlatformBrowser } from '@angular/common';
import { DOCUMENT, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  createDocumentElementSignal,
  defineRootProvider,
  injectRenderer,
  signalElementScrollState,
  toInjectFn,
  toProvideFn,
} from '@ethlete/core';
import { combineLatest, tap } from 'rxjs';
import { injectOverlayManager } from './overlay-manager';
import { markOverlayScrollBlockerActive } from './overlay-scroll-blocker-registry';

const OVERLAY_SCROLL_BLOCKER_DEF = /* @__PURE__ */ defineRootProvider(
  () => {
    const overlayManager = injectOverlayManager();
    const document = inject(DOCUMENT);
    const isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
    const renderer = injectRenderer();
    const documentScrollState = signalElementScrollState(createDocumentElementSignal());

    markOverlayScrollBlockerActive(document);

    const manualLocks = signal<ReadonlyMap<Document, number>>(new Map());

    const blockedDocuments = computed(
      () => {
        const documents = new Set<Document>(manualLocks().keys());

        for (const overlayRef of overlayManager.openOverlays()) {
          const elements = overlayRef.elements;

          if (overlayRef.config.container) continue;

          if (overlayRef.config.mode !== 'non-modal' || !!elements?.backdropElement()) {
            documents.add(elements?.hostElement.ownerDocument ?? document);
          }
        }

        return documents;
      },
      { equal: (a, b) => a.size === b.size && [...a].every((entry) => b.has(entry)) },
    );

    const savedOffsets = new Map<Document, { top: number; left: number; path: string | null }>();

    const canScrollVertically = (target: Document) => {
      const root = target.documentElement;

      return root.scrollHeight > root.clientHeight;
    };

    const lock = (target: Document) => {
      const view = target.defaultView;
      const root = target.documentElement;

      savedOffsets.set(target, {
        top: view?.scrollY ?? 0,
        left: view?.scrollX ?? 0,
        path: view?.location.pathname ?? null,
      });

      // eslint-disable-next-line ethlete/prefer-viewport-size -- a one-off read in the window of target, which may be a pop-up
      const showsClassicScrollbar = !!view && view.innerWidth > root.clientWidth;

      renderer.setStyle(root, { overflow: 'hidden', scrollbarGutter: showsClassicScrollbar ? 'stable' : null });
    };

    const unlock = (target: Document) => {
      const offsets = savedOffsets.get(target);

      if (!offsets) return;

      savedOffsets.delete(target);

      const root = target.documentElement;
      const view = target.defaultView;

      renderer.setStyle(root, { overflow: null, scrollbarGutter: null });

      if (!view || view.location.pathname !== offsets.path) return;
      if (view.scrollX === offsets.left && view.scrollY === offsets.top) return;

      renderer.setStyle(root, { scrollBehavior: 'auto' });
      view.scrollTo(offsets.left, offsets.top);
      renderer.setStyle(root, { scrollBehavior: null });
    };

    inject(DestroyRef).onDestroy(() => [...savedOffsets.keys()].forEach(unlock));

    const reconcile = () => {
      if (!isBrowser) return;

      const blocked = blockedDocuments();

      for (const target of [...savedOffsets.keys()]) {
        if (!blocked.has(target)) unlock(target);
      }

      for (const target of blocked) {
        if (!savedOffsets.has(target) && canScrollVertically(target)) {
          lock(target);
        }
      }
    };

    combineLatest([toObservable(blockedDocuments), toObservable(documentScrollState)])
      .pipe(tap(reconcile), takeUntilDestroyed())
      .subscribe();

    const lockDocument = (target: Document = document) => {
      const next = new Map(manualLocks());
      next.set(target, (next.get(target) ?? 0) + 1);
      manualLocks.set(next);
      reconcile();

      let released = false;

      return () => {
        if (released) return;

        released = true;

        const after = new Map(manualLocks());
        const count = (after.get(target) ?? 0) - 1;

        if (count > 0) after.set(target, count);
        else after.delete(target);

        manualLocks.set(after);
        reconcile();
      };
    };

    const api = { lock: lockDocument };

    return api;
  },
  { name: 'Overlay Scroll Blocker' },
);

/**
 * Blocks page scrolling while a modal overlay is open, in the window the overlay is mounted in.
 * Register once via `provideOverlay()` (or call `injectOverlayScrollBlocker()` in an environment initializer).
 * `injectOverlayScrollBlocker().lock(document?)` also locks page scroll outside any overlay and returns an idempotent
 * release function; the page stays locked until every modal overlay and every manual lock is gone.
 */
export const provideOverlayScrollBlocker = /* @__PURE__ */ toProvideFn(OVERLAY_SCROLL_BLOCKER_DEF);
export const injectOverlayScrollBlocker = /* @__PURE__ */ toInjectFn(OVERLAY_SCROLL_BLOCKER_DEF);
