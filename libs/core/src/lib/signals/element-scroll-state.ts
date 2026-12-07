import { ElementRef, NgZone, Signal, computed, effect, inject, linkedSignal } from '@angular/core';
import { equal } from '../utils/comparison';
import { SignalElementBindingType, buildElementSignal, firstElementSignal } from './element';
import { NullableElementDimensions, createElementDimensions } from './element-dimensions';
import { signalElementMutations } from './element-mutations';
import { signalIsRendered } from './render-utils';

export type SignalElementScrollStateOptions = {
  /** The initial scroll position to scroll to. Once a truthy value get's emitted, all further values will be ignored. */
  initialScrollPosition?: Signal<ScrollToOptions | null>;

  /**
   * Which DOM mutations request a new scroll measurement. Narrow these options when only some mutations
   * can affect overflow.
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
  const elements = buildElementSignal(el);
  const observedEl = firstElementSignal(elements);
  const elementMutations = signalElementMutations(elements, options?.mutations ?? DEFAULT_SCROLL_STATE_MUTATIONS);
  const isRendered = signalIsRendered();
  const emptyDimensions = createElementDimensions(null);
  const dimensions = linkedSignal({
    source: () => observedEl().currentElement,
    computation: () => emptyDimensions,
    equal: (a, b) =>
      equal(a.client, b.client) &&
      equal(a.scroll, b.scroll) &&
      equal(a.offset, b.offset) &&
      equal(a.rect?.(), b.rect?.()),
  });

  const measure = (element: HTMLElement) => {
    if (observedEl().currentElement !== element) return;

    const snapshot = createElementDimensions(element, element.getBoundingClientRect());
    zone.run(() => dimensions.set(snapshot));
  };

  const resizeObserver =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(([entry]) => {
          if (entry) measure(entry.target as HTMLElement);
        });

  effect((onCleanup) => {
    if (!isRendered()) return;

    const element = observedEl().currentElement;
    elementMutations();
    if (!element) return;

    if (resizeObserver) {
      // Re-observing requests a delivery even when a mutation changes overflow without resizing the element.
      resizeObserver.observe(element);
      onCleanup(() => resizeObserver.unobserve(element));
    } else if (typeof requestAnimationFrame !== 'undefined') {
      const frame = requestAnimationFrame(() => measure(element));
      onCleanup(() => cancelAnimationFrame(frame));
    }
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
    const elementDimensions = isRendered() ? dimensions() : emptyDimensions;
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
