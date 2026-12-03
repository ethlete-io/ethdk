import { DestroyRef, effect, inject, linkedSignal, Signal } from '@angular/core';
import { nextFrame } from '../animations/animation-utils';

/**
 * True from a change of `themeClass` until two frames later, so the host can carry
 * `data-et-theme-swap` while the browser resolves the new theme and components skip their colour
 * transitions for it. The first value is not a swap.
 */
export const createThemeSwapSignal = (themeClass: Signal<string>) => {
  const swapping = linkedSignal<string, boolean>({
    source: themeClass,
    computation: (_, previous) => previous !== undefined,
  });

  let cancel: () => void = () => undefined;

  effect(() => {
    if (!swapping()) return;

    cancel();
    cancel = nextFrame(() => swapping.set(false));
  });

  inject(DestroyRef).onDestroy(() => cancel());

  return swapping.asReadonly();
};
