import {
  afterNextRender,
  DOCUMENT,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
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
  const injector = inject(Injector);
  const isRendered = signalIsRendered();

  const initialValue = () => createElementDimensions(firstEl().currentElement);

  // A viewChild.required throws NG0951 until the view exists, so the element is first read in the effect.
  const elementDimensionsSignal = signal<NullableElementDimensions>(createElementDimensions(null));

  let observer: ResizeObserver | null = null;

  effect(() => {
    const els = firstEl();
    const rendered = isRendered();

    untracked(() => {
      if (!rendered) {
        elementDimensionsSignal.set(initialValue());

        return;
      }

      afterNextRender({ read: () => elementDimensionsSignal.set(initialValue()) }, { injector });

      if (typeof ResizeObserver === 'undefined') {
        return;
      }

      observer ??= new ResizeObserver((entries) => {
        const entry = entries[0];

        if (entry) {
          const target = entry.target as HTMLElement;
          const newDimensions = createElementDimensions(target);

          zone.run(() => elementDimensionsSignal.set(newDimensions));
        }
      });
      observer.disconnect();

      if (els.currentElement) {
        const computedDisplay = els.currentElement.ownerDocument.defaultView?.getComputedStyle(
          els.currentElement,
        ).display;
        const currentElIsAngularComponent = els.currentElement?.tagName.toLowerCase().includes('-');

        if (computedDisplay === 'inline' && isDevMode() && currentElIsAngularComponent) {
          console.error(
            `Element <${els.currentElement?.tagName.toLowerCase()}> is an Angular component and has a display of 'inline'. Inline elements cannot be observed for dimensions. Please change it to 'block' or something else.`,
          );
        }

        observer.observe(els.currentElement);
      }
    });
  });

  destroyRef.onDestroy(() => observer?.disconnect());

  return computed(() => elementDimensionsSignal(), {
    equal: (a, b) => equal(a, b),
  });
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
