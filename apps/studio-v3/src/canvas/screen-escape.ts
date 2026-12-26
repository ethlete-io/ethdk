/* eslint-disable ethlete/no-dom-query -- what is open in the page is the agent's own markup; no Angular query sees it */
import { OverlayRef } from '@ethlete/components';
import { animationFrames, last, map, Observable, take } from 'rxjs';

const OPEN_STATE = ['class', 'hidden', 'open', 'aria-expanded', 'aria-hidden', 'inert'];
/** An Angular page draws what its key handler changed one frame later. */
const ANSWER_FRAMES = 3;

/** An overlay stays in the list of open ones until its leave animation ends, but takes no Escape any more. */
export const isOverlayClosing = (overlay: OverlayRef) => {
  const subscription = overlay.beforeClosedEvent().subscribe();
  const hasEnded = subscription.closed;
  subscription.unsubscribe();

  return hasEnded;
};

/** The parts one by one: an overlay that leaves takes them apart before a MutationObserver hears of it. */
export const overlayPartsOf = ({ elements }: OverlayRef): Element[] =>
  elements
    ? [elements.rootElement, elements.hostElement, elements.paneElement, elements.backdropElement()].filter(
        (part) => part !== null,
      )
    : [];

const isOnlyIn = (parts: Element[], { target, addedNodes, removedNodes }: MutationRecord) => {
  const isInPart = (node: Node) => parts.some((part) => part.contains(node));
  const moved = [...addedNodes, ...removedNodes];

  return isInPart(target) || (moved.length > 0 && moved.every(isInPart));
};

/**
 * Whether the page in `box` closed something of its own on the Escape that reaches it now.
 * What still moves in `closing` answers an earlier Escape.
 */
export const pageAnswersEscape$ = (event: KeyboardEvent, { box, closing }: { box: HTMLElement; closing: Element[] }) =>
  new Observable<boolean>((subscriber) => {
    if (box.querySelector(':popover-open')) {
      subscriber.next(true);
      subscriber.complete();

      return;
    }
    const leaving = [...closing, ...box.querySelectorAll('studio-backdrop')];
    let changed = false;
    // eslint-disable-next-line ethlete/no-native-observers -- watches three frames of a page outside every template
    const observer = new MutationObserver((records) => {
      changed ||= records.some((record) => !isOnlyIn(leaving, record));
    });
    observer.observe(box, { subtree: true, childList: true, attributes: true, attributeFilter: OPEN_STATE });
    subscriber.add(() => observer.disconnect());
    subscriber.add(
      animationFrames()
        .pipe(
          take(ANSWER_FRAMES),
          last(),
          map(() => changed || event.defaultPrevented),
        )
        .subscribe(subscriber),
    );
  });
