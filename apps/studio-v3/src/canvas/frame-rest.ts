/* eslint-disable ethlete/no-dom-query -- the moving things are the agent's own markup; no Angular query sees them */
import { fromEvent, merge, tap } from 'rxjs';

/** Everything a page draws on the canvas; the frame of the prototype is a screen and moves as designed. */
const RESTING = '[data-frame-key]:not([data-screen])';
const DRAWN_CHANGES: MutationObserverInit = {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: ['class', 'style', 'hidden', 'open', 'data-open', 'data-state', 'aria-expanded', 'data-screen'],
};
const MOTION_STARTS = ['animationstart', 'transitionrun'];
/** The middle of its way through the view: a thing came in completely and does not leave yet. */
const IN_VIEW_PERCENT = 50;

type RangedTime = CSSNumericValue & { value?: number };

const isTimed = ({ timeline }: Animation) => !timeline || timeline instanceof DocumentTimeline;

const restInView = (animation: Animation) => {
  const isMovedByView = animation.timeline?.constructor.name === 'ViewTimeline';
  if (!isMovedByView || animation.currentTime === null) return;
  const start = (animation.startTime as RangedTime | null)?.value ?? 0;
  animation.pause();
  animation.currentTime = CSS.percent(IN_VIEW_PERCENT - start);
};

/** Where an animation without an end stands: at its start, one of the SDK halfway, as its loaders show next to nothing at their start. */
const endlessRestOf = (animation: Animation) => {
  if (!(animation instanceof CSSAnimation) || !animation.animationName.startsWith('et-')) return 0;
  const { delay = 0, duration } = animation.effect?.getComputedTiming() ?? {};

  return delay + Number(duration) / 2;
};

/** Shows an animation as it stands when it is over; one without an end stands still, one the design paused stays. */
export const restAnimation = (animation: Animation) => {
  if (animation.playState !== 'running') return;
  if (!isTimed(animation)) {
    restInView(animation);
  } else if (animation.playbackRate === 0 || animation.effect?.getComputedTiming().endTime === Infinity) {
    animation.pause();
    animation.currentTime = endlessRestOf(animation);
  } else animation.finish();
};

const restIn = (frame: Element) => {
  for (const animation of frame.getAnimations({ subtree: true })) restAnimation(animation);
};

const frameAround = (element: Element) => element.closest(RESTING);

const framesAt = (element: Element) => {
  const around = frameAround(element);

  return around ? [around] : [...element.querySelectorAll(RESTING)];
};

const isElement = (node: Node) => node instanceof Element;

const changedElementsOf = ({ type, target, addedNodes }: MutationRecord) =>
  type === 'childList' && isElement(target) && !frameAround(target)
    ? [...addedNodes].filter(isElement)
    : [target].filter(isElement);

/** Keeps the pages in `layer` in their finished picture; the function it returns ends that. */
export const keepAtRest = (layer: HTMLElement) => {
  const startsSeenAt = new WeakMap<Element, CSSNumberish | null>();
  const restStarted = ({ target }: Event) => {
    const frame = target instanceof Element ? frameAround(target) : null;
    if (!frame) return;
    // All motions of a frame that start together report one by one at the same time of the timeline.
    const { currentTime } = layer.ownerDocument.timeline;
    if (startsSeenAt.get(frame) === currentTime) return;
    startsSeenAt.set(frame, currentTime);
    restIn(frame);
  };
  const holdVideo = ({ target }: Event) => {
    if (!(target instanceof HTMLVideoElement) || !target.closest(RESTING)) return;
    target.pause();
    target.currentTime = 0;
  };
  // eslint-disable-next-line ethlete/no-native-observers -- its callback runs before the paint, so the first step of a motion is never seen
  const observer = new MutationObserver((changes) => {
    for (const frame of new Set(changes.flatMap(changedElementsOf).flatMap(framesAt))) restIn(frame);
  });
  observer.observe(layer, DRAWN_CHANGES);
  const listening = merge(
    ...MOTION_STARTS.map((type) => fromEvent(layer, type).pipe(tap(restStarted))),
    fromEvent(layer, 'play', { capture: true }).pipe(tap(holdVideo)),
  ).subscribe();
  framesAt(layer).forEach(restIn);

  return () => {
    observer.disconnect();
    listening.unsubscribe();
  };
};
