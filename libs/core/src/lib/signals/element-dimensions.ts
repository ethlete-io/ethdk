import {
  DOCUMENT,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  isDevMode,
  NgZone,
  Signal,
  signal,
  untracked,
} from '@angular/core';
import { equal } from '../utils/comparison';
import { buildElementSignal, firstElementSignal, SignalElementBindingType } from './element';
import { signalIsRendered } from './render-utils';
import { memoizeSignal } from './signal-data-utils';

export type LogicalSize = {
  inlineSize: number;
  blockSize: number;
};

export type ElementRect = {
  bottom: number;
  height: number;
  left: number;
  right: number;
  top: number;
  width: number;
  x: number;
  y: number;
};

export type ElementSize = {
  width: number;
  height: number;
};

export const boundingClientRectToElementRect = (rect: DOMRectReadOnly): ElementRect => ({
  bottom: rect.bottom,
  height: rect.height,
  left: rect.left,
  right: rect.right,
  top: rect.top,
  width: rect.width,
  x: rect.x,
  y: rect.y,
});

export const createElementDimensions = (el: HTMLElement | null, rect?: DOMRect): NullableElementDimensions => {
  if (!el) {
    return {
      rect: null,
      client: null,
      scroll: null,
      offset: null,
    };
  }

  const cachedNormalizedRect = rect ? boundingClientRectToElementRect(rect) : null;
  const rectFn = () =>
    cachedNormalizedRect ? cachedNormalizedRect : boundingClientRectToElementRect(el.getBoundingClientRect());

  return {
    rect: rectFn,
    client: { width: el.clientWidth, height: el.clientHeight },
    scroll: { width: el.scrollWidth, height: el.scrollHeight },
    offset: { width: el.offsetWidth, height: el.offsetHeight },
  };
};

const unmeasuredDimensions = /* @__PURE__ */ new WeakSet<NullableElementDimensions>();

const createLazyElementDimensions = (el: HTMLElement): NullableElementDimensions => {
  let measured: NullableElementDimensions | null = null;
  const measure = () => (measured ??= createElementDimensions(el));

  const dimensions = {} as NullableElementDimensions;

  for (const key of ['rect', 'client', 'scroll', 'offset'] as const) {
    Object.defineProperty(dimensions, key, {
      enumerable: true,
      get: () => {
        unmeasuredDimensions.delete(dimensions);
        return measure()[key];
      },
    });
  }

  unmeasuredDimensions.add(dimensions);

  return dimensions;
};

const dimensionsEqual = (a: NullableElementDimensions, b: NullableElementDimensions) =>
  a === b || (!unmeasuredDimensions.has(a) && !unmeasuredDimensions.has(b) && equal(a, b));

type ResizeListener = { zone: NgZone } & (
  { set: (dimensions: NullableElementDimensions) => void } | { notify: () => void }
);

type SharedResizeObserver = {
  observer: ResizeObserver;
  listeners: Map<Element, Set<ResizeListener>>;
};

let sharedResizeObserver: SharedResizeObserver | null = null;

const createSharedResizeObserver = (): SharedResizeObserver => {
  const listeners = new Map<Element, Set<ResizeListener>>();

  // All sizes are read before any listener runs: a listener's change detection writes to the DOM, and a read after it forces a layout per element.
  const observer = new ResizeObserver((entries) => {
    const updates = new Map<NgZone, (() => void)[]>();

    for (const entry of entries) {
      const targetListeners = listeners.get(entry.target);
      if (!targetListeners?.size) continue;

      let dimensions: NullableElementDimensions | undefined;

      for (const listener of targetListeners) {
        const zoneUpdates = updates.get(listener.zone) ?? [];
        if ('set' in listener) {
          const measurement = (dimensions ??= createElementDimensions(entry.target as HTMLElement));
          zoneUpdates.push(() => listener.set(measurement));
        } else {
          zoneUpdates.push(listener.notify);
        }
        updates.set(listener.zone, zoneUpdates);
      }
    }

    for (const [zone, zoneUpdates] of updates) {
      zone.run(() => zoneUpdates.forEach((update) => update()));
    }
  });

  return { observer, listeners };
};

export const observeElementResize = (el: HTMLElement, listener: ResizeListener) => {
  const shared = (sharedResizeObserver ??= createSharedResizeObserver());
  const targetListeners = shared.listeners.get(el) ?? new Set();

  if (!targetListeners.size) {
    shared.listeners.set(el, targetListeners);
    shared.observer.observe(el);
  }

  targetListeners.add(listener);

  return () => {
    targetListeners.delete(listener);
    if (targetListeners.size) return;

    shared.listeners.delete(el);
    shared.observer.unobserve(el);

    if (shared.listeners.size || sharedResizeObserver !== shared) return;

    shared.observer.disconnect();
    sharedResizeObserver = null;
  };
};

export type ElementDimensions = {
  rect: () => ElementRect;
  client: ElementSize;
  scroll: ElementSize;
  offset: ElementSize;
};

export type NullableElementDimensions = {
  [K in keyof ElementDimensions]: ElementDimensions[K] | null;
};

export const signalElementDimensions = (el: SignalElementBindingType) => {
  const destroyRef = inject(DestroyRef);
  const elements = buildElementSignal(el);
  const firstEl = firstElementSignal(elements);
  const zone = inject(NgZone);
  const isRendered = signalIsRendered();

  // A viewChild.required throws NG0951 until the view exists, so the element is first read in the effect.
  const elementDimensionsSignal = signal<NullableElementDimensions>(createElementDimensions(null));
  const listener: ResizeListener = { zone, set: (dimensions) => elementDimensionsSignal.set(dimensions) };

  let stopObserving: (() => void) | null = null;

  effect(() => {
    const els = firstEl();
    const rendered = isRendered();

    untracked(() => {
      const currentElement = els.currentElement;

      stopObserving?.();
      stopObserving = null;

      elementDimensionsSignal.set(
        currentElement ? createLazyElementDimensions(currentElement) : createElementDimensions(null),
      );

      if (!rendered || !currentElement || typeof ResizeObserver === 'undefined') {
        return;
      }

      if (isDevMode() && currentElement.tagName.includes('-')) {
        const computedDisplay = currentElement.ownerDocument.defaultView?.getComputedStyle(currentElement).display;

        if (computedDisplay === 'inline') {
          console.error(
            `Element <${currentElement.tagName.toLowerCase()}> is an Angular component and has a display of 'inline'. Inline elements cannot be observed for dimensions. Please change it to 'block' or something else.`,
          );
        }
      }

      stopObserving = observeElementResize(currentElement, listener);
    });
  });

  destroyRef.onDestroy(() => stopObserving?.());

  return computed(() => elementDimensionsSignal(), { equal: dimensionsEqual });
};

export const signalHostElementDimensions = () => signalElementDimensions(inject<ElementRef<HTMLElement>>(ElementRef));

export const injectViewportSize = /* @__PURE__ */ memoizeSignal((): Signal<ElementSize> => {
  const document = inject(DOCUMENT);
  const zone = inject(NgZone);
  const destroyRef = inject(DestroyRef);

  const getSize = (): ElementSize => {
    const vv = (document.defaultView as Window | null)?.visualViewport;
    if (vv) return { width: vv.width, height: vv.height };
    const win = document.defaultView;
    return { width: win?.innerWidth ?? 0, height: win?.innerHeight ?? 0 };
  };

  const size = signal<ElementSize>(getSize());

  const onResize = () => zone.run(() => size.set(getSize()));

  const vv = (document.defaultView as Window | null)?.visualViewport;
  if (vv) {
    vv.addEventListener('resize', onResize);
    destroyRef.onDestroy(() => vv.removeEventListener('resize', onResize));
  } else {
    const win = document.defaultView;
    win?.addEventListener('resize', onResize);
    destroyRef.onDestroy(() => win?.removeEventListener('resize', onResize));
  }

  return size;
});
