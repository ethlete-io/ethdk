import { DestroyRef, Renderer2, inject } from '@angular/core';
import { injectHostElement } from '@ethlete/core';

/** Keeps clicks on the host from every listener on it, a consumer's template `(click)` included, while `isInactive` is true. */
export const blockInactiveClicks = (isInactive: () => boolean) => {
  const host = injectHostElement();
  const renderer = inject(Renderer2);

  const block = (event: MouseEvent) => {
    if (!isInactive()) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
  };

  // Must stay capture listeners: at the target they run before every bubble listener, so they beat a
  // consumer's template `(click)` on the same element. As bubble listeners they run after it.
  const unlisteners = (['click', 'auxclick'] as const).map((type) =>
    renderer.listen(host, type, block, { capture: true }),
  );

  inject(DestroyRef).onDestroy(() => unlisteners.forEach((unlisten) => unlisten()));
};
