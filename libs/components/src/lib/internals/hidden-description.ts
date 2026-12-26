import { ElementRef, Renderer2, afterRenderEffect, computed, inject } from '@angular/core';
import { createComponentId } from '@ethlete/core';

export type HiddenDescriptionOptions = {
  /** The ids the host is already described by. */
  describedBy: () => string | null | undefined;
  /** The texts that apply right now; falsy entries are left out. */
  texts: () => readonly (string | false | null | undefined)[];
};

/**
 * Describes the host element with visually hidden texts, for a state its role has no ARIA attribute for.
 * Returns the value for the host's `aria-describedby`.
 */
export const createHiddenDescription = (options: HiddenDescriptionOptions) => {
  const elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  const renderer = inject(Renderer2);
  const id = createComponentId('et-hidden-description');
  const text = computed(() => options.texts().filter(Boolean).join(', '));

  afterRenderEffect((onCleanup) => {
    if (!text()) return;

    const host = elementRef.nativeElement;
    const description = renderer.createElement('span') as HTMLSpanElement;

    renderer.setAttribute(description, 'id', id);
    renderer.setAttribute(description, 'hidden', '');
    renderer.setProperty(description, 'textContent', text());
    renderer.appendChild(host, description);
    onCleanup(() => renderer.removeChild(host, description));
  });

  return computed(() => [options.describedBy(), text() && id].filter(Boolean).join(' ') || null);
};
