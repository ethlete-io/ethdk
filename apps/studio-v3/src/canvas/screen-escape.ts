/* eslint-disable ethlete/no-dom-query -- what is open in the page is the agent's own markup; no Angular query sees it */
import { animationFrames, last, map, Observable, take } from 'rxjs';

const OPEN_STATE = ['class', 'hidden', 'open', 'aria-expanded', 'aria-hidden', 'inert'];
/** An Angular page draws what its key handler changed one frame later. */
const ANSWER_FRAMES = 3;

/** Whether the page in `box` closed something of its own on the Escape that reaches it now. */
export const pageAnswersEscape$ = (box: HTMLElement, event: KeyboardEvent) =>
  new Observable<boolean>((subscriber) => {
    if (box.querySelector(':popover-open')) {
      subscriber.next(true);
      subscriber.complete();

      return;
    }
    let changed = false;
    // eslint-disable-next-line ethlete/no-native-observers -- watches three frames of a page outside every template
    const observer = new MutationObserver(() => (changed = true));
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
