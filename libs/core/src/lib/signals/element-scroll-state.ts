import { isPlatformBrowser } from '@angular/common';
import {
  DestroyRef,
  PLATFORM_ID,
  ElementRef,
  NgZone,
  Signal,
  computed,
  effect,
  inject,
  linkedSignal,
} from '@angular/core';
import { equal } from '../utils/comparison';
import { SignalElementBindingType, buildElementSignal, firstElementSignal } from './element';
import { NullableElementDimensions, createElementDimensions, observeElementResize } from './element-dimensions';
import { signalElementMutations } from './element-mutations';
import { signalIsRendered } from './render-utils';

export type SignalElementScrollStateOptions = {
  /** The initial scroll position to scroll to. Once a truthy value get's emitted, all further values will be ignored. */
  initialScrollPosition?: Signal<ScrollToOptions | null>;

  /**
   * What the underlying `MutationObserver` watches for - a proxy for "the content may have changed size, so
   * re-measure whether it still overflows". The default is deliberately broad.
   *
   * Narrow it wherever the consumer knows better. With `attributes: true`, style and class writes anywhere
   * in the subtree can schedule an overflow measurement for the next animation frame.
   */
  mutations?: MutationObserverInit;
};

const DEFAULT_SCROLL_STATE_MUTATIONS: MutationObserverInit = { childList: true, subtree: true, attributes: true };

export type ElementScrollState = {
  canScroll: boolean;
  canScrollHorizontally: boolean;
  canScrollVertically: boolean;
  elementDimensions: NullableElementDimensions;
};

export const signalElementScrollState = (el: SignalElementBindingType, options?: SignalElementScrollStateOptions) => {
  const zone = inject(NgZone);
  const isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  const elements = buildElementSignal(el);
  const observedEl = firstElementSignal(elements);
  const elementMutations = signalElementMutations(elements, options?.mutations ?? DEFAULT_SCROLL_STATE_MUTATIONS);
  const isRendered = signalIsRendered();
  const emptyDimensions = createElementDimensions(null);
  const dimensions = linkedSignal({
    source: () => (isRendered() ? observedEl().currentElement : null),
    computation: (element) => (element && isBrowser ? createElementDimensions(element) : emptyDimensions),
    equal: (a, b) => equal(a.client, b.client) && equal(a.scroll, b.scroll) && equal(a.offset, b.offset),
  });

  let frame: number | undefined;
  const scheduleMeasurement = () => {
    if (!isBrowser || frame !== undefined || typeof requestAnimationFrame === 'undefined') return;

    frame = requestAnimationFrame(() => {
      frame = undefined;
      dimensions.set(createElementDimensions(observedEl().currentElement));
    });
  };

  effect((onCleanup) => {
    if (!isRendered()) return;

    const element = observedEl().currentElement;
    scheduleMeasurement();

    if (element && typeof ResizeObserver !== 'undefined') {
      onCleanup(observeElementResize(element, { zone, notify: scheduleMeasurement }));
    }
  });

  effect(() => {
    if (!isRendered()) return;

    elementMutations();
    scheduleMeasurement();
  });

  inject(DestroyRef).onDestroy(() => {
    if (frame !== undefined) cancelAnimationFrame(frame);
  });

  const initialScrollPosition = options?.initialScrollPosition;

  if (initialScrollPosition) {
    const ref = effect(() => {
      if (!isRendered()) return;

      const scrollPosition = initialScrollPosition();
      const element = observedEl().currentElement;

      if (scrollPosition && element) {
        if (scrollPosition.left !== undefined) element.scrollLeft = scrollPosition.left;
        if (scrollPosition.top !== undefined) element.scrollTop = scrollPosition.top;
        ref.destroy();
      }
    });
  }

  return computed<ElementScrollState>(() => {
    const elementDimensions = dimensions();
    const { client, scroll } = elementDimensions;
    const canScrollHorizontally = !!client && !!scroll && scroll.width > client.width;
    const canScrollVertically = !!client && !!scroll && scroll.height > client.height;

    return {
      canScroll: canScrollHorizontally || canScrollVertically,
      canScrollHorizontally,
      canScrollVertically,
      elementDimensions,
    };
  });
};

export const signalHostElementScrollState = () => signalElementScrollState(inject<ElementRef<HTMLElement>>(ElementRef));
