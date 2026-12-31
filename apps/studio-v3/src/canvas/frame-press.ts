/* eslint-disable ethlete/no-dom-query -- the pressed elements are the agent's own markup; no Angular query sees them */
import { AngularRenderer } from '@ethlete/core';
import { animationFrames, concatMap, from, last, map, Observable, scan, takeWhile, tap } from 'rxjs';
import { frameBoxOf } from '../app/sheet-trigger.directive';
import { hasBackdrop } from './frame-beyond-screen';
import { watchOpened } from './frame-opened';
import { NOT_KEPT } from './kept-page';

/** Fewer than the frames an SDK overlay needs to enter let it take the focus after `inert` ends. */
const STILL_FRAMES = 12;
const LONGEST_WAIT = 2000;

type PressOptions = {
  host: HTMLElement;
  ids: readonly string[];
  skipsMotion: boolean;
  measuresOpened: boolean;
  renderer: AngularRenderer;
  draw: () => void;
  /** Runs the click and what it draws, so that a script that never ends is known by its frame. */
  run: (press: () => void) => void;
  /** How often the page's files were taken in until now. */
  drawCounts: () => string;
};

export type Pressed = {
  missing: string[];
  /** The offset at which the page shows, where it stands now, the element that opened what lies over it. */
  scroll: () => number;
  isRebuilt: () => boolean;
  finishMotion: () => void;
};

const elementOf = (host: HTMLElement, id: string) => {
  const found = [...(frameBoxOf(host) ?? host).querySelectorAll<HTMLElement>(`[id=${JSON.stringify(id)}]${NOT_KEPT}`)];

  return found.find((element) => element.checkVisibility());
};

/** 0 for an element on the first screen or fixed to the screen, else the offset that brings it to the middle. */
const scrollTo = (element: HTMLElement, box: HTMLElement) => {
  for (let at: HTMLElement | null = element; at && at !== box; at = at.parentElement)
    if (getComputedStyle(at).position === 'fixed') return 0;
  const outer = box.getBoundingClientRect();
  const zoom = outer.width / box.offsetWidth;
  const { top, bottom } = element.getBoundingClientRect();
  const scrolled = box.querySelector('[data-frame-scroll]')?.scrollTop ?? 0;
  const topIn = (y: number) => (y - outer.top) / zoom - box.clientTop + scrolled;
  const screen = parseFloat(getComputedStyle(box).getPropertyValue('--studio-vh')) * 100;

  return topIn(bottom) <= screen ? 0 : Math.max(0, Math.round((topIn(top) + topIn(bottom) - screen) / 2));
};

const movingIn = (box: HTMLElement) =>
  box
    .getAnimations({ subtree: true })
    .filter(
      ({ playState, effect }) => playState === 'running' && Number.isFinite(effect?.getComputedTiming().endTime ?? 0),
    );

const finishMotionIn = (box: HTMLElement) => movingIn(box).forEach((animation) => animation.finish());

const still$ = (box: HTMLElement, skipsMotion: boolean) =>
  animationFrames().pipe(
    scan(
      ({ count }, { elapsed }) => {
        const isMoving = movingIn(box).length > 0;
        if (skipsMotion) finishMotionIn(box);

        return { count: isMoving ? 0 : count + 1, elapsed };
      },
      { count: 0, elapsed: 0 },
    ),
    takeWhile(({ count, elapsed }) => count < STILL_FRAMES && elapsed < LONGEST_WAIT, true),
    last(),
  );

/** The content of every element of the page around `element`; Angular replaces all of it when it draws a changed template again, but so may a script of the page. */
const contentsAround = (host: HTMLElement, element: Element | undefined) => {
  const contents: { holder: HTMLElement; nodes: Node[] }[] = [];
  if (!element || !host.contains(element)) return contents;
  for (let holder = element.parentElement; holder && holder !== host; holder = holder.parentElement)
    contents.push({ holder, nodes: [...holder.childNodes] });

  return contents;
};

const openers = new WeakMap<Element, string>();

/** The id of the pressed element that brought `element` into view. */
export const openerIdOf = (element: Element) => openers.get(element);

const shownIn = (box: HTMLElement) =>
  [...box.querySelectorAll('*')].filter((element) => element.checkVisibility({ visibilityProperty: true }));

export const pressInFrame$ = ({
  host,
  ids,
  skipsMotion,
  measuresOpened,
  renderer,
  draw,
  run,
  drawCounts,
}: PressOptions) =>
  new Observable<Pressed>((subscriber) => {
    const box = frameBoxOf(host) ?? host;
    const missing: string[] = [];
    let opener: HTMLElement | null = null;
    let scroll = 0;
    const counts = drawCounts();
    const contents = contentsAround(host, elementOf(host, ids[0] ?? ''));
    const keepOpened = measuresOpened ? watchOpened(box) : null;
    renderer.setProperty(box, 'inert', true);
    // A frame of the next view stays inert until it is shown; Angular sets it free then.
    const isUnseen = () => box.hasAttribute('data-frame-key') && !box.hasAttribute('data-frame-box');
    subscriber.add(() => renderer.setProperty(box, 'inert', isUnseen()));
    subscriber.add(
      from(ids)
        .pipe(
          concatMap((id) => {
            const element = elementOf(host, id);
            const before = new Set(shownIn(box));
            if (element && !hasBackdrop(box)) {
              opener = element;
              scroll = scrollTo(element, box);
            }
            if (element)
              run(() => {
                element.click();
                draw();
              });
            else missing.push(id);
            // Ordering: a template that changes during the motion takes these away.
            for (const shown of shownIn(box))
              if (!before.has(shown) && (!shown.parentElement || before.has(shown.parentElement)))
                contents.push(...contentsAround(host, shown));
            // Before the next paint: a frame later the person sees the first step of the open animation again.
            if (skipsMotion) finishMotionIn(box);

            return still$(box, skipsMotion).pipe(
              tap(() => {
                for (const shown of shownIn(box)) if (!before.has(shown)) openers.set(shown, id);
              }),
            );
          }),
          last(),
          tap(() => keepOpened?.()),
          map(() => ({
            missing,
            scroll: () => (opener?.checkVisibility() ? (scroll = scrollTo(opener, box)) : scroll),
            finishMotion: () => finishMotionIn(box),
            isRebuilt: () =>
              drawCounts() !== counts &&
              contents.some(({ holder, nodes }) => holder.isConnected && nodes.every((node) => !node.isConnected)),
          })),
          tap(subscriber),
        )
        .subscribe(),
    );
  });
