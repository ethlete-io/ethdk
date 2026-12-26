import { AngularRenderer } from '@ethlete/core';

const TRIGGER_TRACK_PROPERTY = '--_et-scrollable-trigger-track';

const isInFlow = (el: Element) => {
  if (!el.getClientRects().length) return false;

  const { position } = getComputedStyle(el);

  return position !== 'absolute' && position !== 'fixed';
};

const measureTrackBefore = (trigger: HTMLElement, container: HTMLElement) => {
  const { gridAutoFlow, gridTemplateColumns, gridTemplateRows } = getComputedStyle(container);
  const tracks = gridAutoFlow?.startsWith('column') ? gridTemplateColumns : gridTemplateRows;
  const trackCount = tracks?.match(/[\d.]+px/g)?.length ?? 0;

  let followingCount = 0;

  for (let el = trigger.nextElementSibling; el; el = el.nextElementSibling) {
    if (isInFlow(el)) followingCount++;
  }

  return Math.max(1, trackCount - followingCount);
};

type KeepOnTrackBeforeOptions = {
  trigger: HTMLElement;
  container: HTMLElement;
  renderer: AngularRenderer;
};

export const keepOnTrackBefore = ({ trigger, container, renderer }: KeepOnTrackBeforeOptions) => {
  if (typeof MutationObserver === 'undefined' || typeof ResizeObserver === 'undefined') return () => undefined;

  const place = () => {
    renderer.setCssProperty(trigger, TRIGGER_TRACK_PROPERTY, `${measureTrackBefore(trigger, container)}`);
  };

  // Both observers report before the browser computes intersections. Placed any later, for example from an
  // effect, the trigger still lies on the old last item when new items arrive, and fetches a page too many.
  // eslint-disable-next-line ethlete/no-native-observers -- pre-intersection timing, see above
  const resizeObserver = new ResizeObserver(place);

  const observeChildren = () => {
    resizeObserver.disconnect();
    resizeObserver.observe(container);

    for (const child of Array.from(container.children)) {
      if (child !== trigger) resizeObserver.observe(child);
    }

    place();
  };

  // eslint-disable-next-line ethlete/no-native-observers -- pre-intersection timing, see above
  const mutationObserver = new MutationObserver(observeChildren);

  mutationObserver.observe(container, { childList: true });
  observeChildren();

  return () => {
    mutationObserver.disconnect();
    resizeObserver.disconnect();
  };
};
