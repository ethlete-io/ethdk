import { afterNextRender, DestroyRef, inject, signal, Signal } from '@angular/core';
import { injectHostElement, injectRenderer } from '@ethlete/core';

const VISUALLY_HIDDEN = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  margin: '-1px',
  padding: '0',
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: '0',
};

/**
 * A visually hidden live region next to the host element, `null` until the first render. It sits beside the
 * host and not in the body, where a modal dialog around the host would hide it from a screen reader.
 */
export const injectLiveRegion = (politeness: 'polite' | 'assertive'): Signal<HTMLElement | null> => {
  const host = injectHostElement();
  const destroyRef = inject(DestroyRef);
  const renderer = injectRenderer();
  const region = signal<HTMLElement | null>(null);

  afterNextRender(() => {
    const element = renderer.createElement('span');

    renderer.setAttribute(element, 'aria-live', politeness);
    renderer.setStyle(element, VISUALLY_HIDDEN);
    host.after(element);
    region.set(element);
    destroyRef.onDestroy(() => element.remove());
  });

  return region.asReadonly();
};
