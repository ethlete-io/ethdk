/* eslint-disable ethlete/no-dom-query -- what opens and what is fixed is the agent's own markup; no Angular query sees it */
import { AngularRenderer } from '@ethlete/core';
import { OPEN_IN_THE_FRAME } from './frame-screen';

const BACKDROPS = 'studio-backdrop, .et-overlay-runtime-backdrop';

export const hasBackdrop = (box: HTMLElement) => !!box.querySelector(BACKDROPS);

const SIDES = ['top', 'bottom'] as const;
const PERCENT = /(-?[\d.]+)%/gu;

/** Moves what the page fixes to the frame to the same place of the frame's screen; returns the way back. */
const fixToScreen = (renderer: AngularRenderer, box: HTMLElement) => {
  const places = [...box.querySelectorAll<HTMLElement>('[data-design-host] *')].flatMap((element) => {
    if (getComputedStyle(element).position !== 'fixed' || element.closest(`${OPEN_IN_THE_FRAME}, studio-backdrop`))
      return [];
    const style = element.computedStyleMap();

    return SIDES.flatMap((side) => {
      const place = style.get(side)?.toString() ?? 'auto';

      return place === 'auto'
        ? []
        : [{ element, side, place: place.replace(PERCENT, (_, share) => `calc(${share} * var(--studio-vh))`) }];
    });
  });
  for (const { element, side, place } of places) {
    renderer.setCssProperty(element, `--studio-fixed-${side}`, place);
    renderer.setAttribute(element, `data-studio-fixed-${side}`, '');
  }

  return () => {
    for (const { element, side } of places) {
      renderer.setCssProperty(element, `--studio-fixed-${side}`, null);
      renderer.removeAttribute(element, `data-studio-fixed-${side}`);
    }
  };
};

/** Marks every frame in `layer` while a backdrop lies over its page. Returns the way to stop. */
export const watchBeyondScreen = (renderer: AngularRenderer, layer: HTMLElement) => {
  const held = new Map<HTMLElement, () => void>();
  const look = () => {
    const covered = new Set(
      [...layer.querySelectorAll(BACKDROPS)].flatMap(
        (backdrop) => backdrop.closest<HTMLElement>('[data-frame-key]') ?? [],
      ),
    );
    for (const [box, undo] of held) {
      if (covered.has(box)) continue;
      undo();
      renderer.removeAttribute(box, 'data-studio-held');
      held.delete(box);
    }
    for (const box of covered) {
      if (held.has(box)) continue;
      renderer.setAttribute(box, 'data-studio-held', '');
      held.set(box, fixToScreen(renderer, box));
    }
  };
  // eslint-disable-next-line ethlete/no-native-observers -- a backdrop of the SDK or of a held dialog shows only in the DOM of the page
  const observer = new MutationObserver(look);
  observer.observe(layer, { subtree: true, childList: true });

  return () => observer.disconnect();
};
