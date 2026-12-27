/* eslint-disable ethlete/no-dom-query -- what is open in the page is the agent's own markup; no Angular query sees it */
import { ApplicationRef } from '@angular/core';
import { OverlayRef } from '@ethlete/components';
import { animationFrames, filter, fromEvent, last, merge, Observable, of, switchMap, take, takeUntil, tap } from 'rxjs';
import { canvasTimer$ } from './page-rest';

/** What the key can change without a trace in the markup, on whatever element has it. */
const LIVE_STATE = ['value', 'checked', 'indeterminate', 'selected', 'selectionStart', 'selectionEnd'];
/** How long the page may go on with the key in timers and frames of its own. */
const ANSWER_FRAMES = 3;
const MICROTASKS = 8;

/** An overlay stays in the list of open ones until its leave animation ends, but takes no Escape any more. */
export const isOverlayClosing = (overlay: OverlayRef) => {
  const subscription = overlay.beforeClosedEvent().subscribe();
  const hasEnded = subscription.closed;
  subscription.unsubscribe();

  return hasEnded;
};

type Start = (run: (...args: unknown[]) => void, ...rest: unknown[]) => number;

/** Within one task: neither a timer nor a frame of the page can run in between. */
const afterMicrotasks = (work: () => void, left = MICROTASKS) =>
  queueMicrotask(() => (left ? afterMicrotasks(work, left - 1) : work()));

const draw = (app: ApplicationRef) => {
  try {
    app.tick();
  } catch (error) {
    reportError(error);
  }
};

const liveStateOf = (box: HTMLElement): unknown[] => {
  const page = box.ownerDocument;
  const selection = page.getSelection();
  const elements = [...box.querySelectorAll('*')];

  return [
    page.activeElement,
    selection?.anchorNode,
    selection?.anchorOffset,
    selection?.focusNode,
    selection?.focusOffset,
    ...box.querySelectorAll(':popover-open'),
    ...elements.flatMap((element) =>
      LIVE_STATE.filter((name) => name in element).map((name) => Reflect.get(element, name)),
    ),
  ];
};

const isSame = (before: unknown[], after: unknown[]) =>
  before.length === after.length && before.every((value, index) => Object.is(value, after[index]));

/** Done once every listener has had the key, also when one of them stops it on its way. */
const keyIsThrough$ = (event: KeyboardEvent, view: Window) =>
  merge(
    fromEvent(view, 'keydown'),
    new Observable<void>((subscriber) => {
      for (const name of ['stopPropagation', 'stopImmediatePropagation'] as const) {
        const stop = event[name].bind(event);
        event[name] = () => {
          stop();
          afterMicrotasks(() => subscriber.next());
        };
      }
    }),
    canvasTimer$(0),
  ).pipe(take(1));

/**
 * Whether the page in `box` answers this Escape: it changes because of the key, not by itself at the same moment.
 * A prevented default alone is no answer: Angular prevents it for every handler whose expression is `false`.
 * Subscribe while the key is on its way down, before the page hears it.
 */
export const pageAnswersEscape$ = (
  event: KeyboardEvent,
  { box, app, view }: { box: HTMLElement; app: ApplicationRef; view: Window },
) =>
  new Observable<boolean>((subscriber) => {
    let isAnswered = false;
    let isGoingOn = false;
    let endStep = () => undefined as void;

    const startStep = () => {
      endStep();
      // Drawn before and after the step: what the page changed by itself would else be drawn together with the answer.
      draw(app);
      // eslint-disable-next-line ethlete/no-native-observers -- watches single steps of a page outside every template
      const observer = new MutationObserver(() => (isAnswered = true));
      observer.observe(box, { subtree: true, childList: true, attributes: true, characterData: true });
      const before = liveStateOf(box);
      const { setTimeout, requestAnimationFrame } = globalThis;
      Object.assign(globalThis, {
        setTimeout: followed(setTimeout as unknown as Start),
        requestAnimationFrame: followed(requestAnimationFrame as Start),
      });
      endStep = () => {
        endStep = () => undefined;
        Object.assign(globalThis, { setTimeout, requestAnimationFrame });
        draw(app);
        isAnswered ||= observer.takeRecords().length > 0 || !isSame(before, liveStateOf(box));
        observer.disconnect();
      };
    };
    /** Drawn first: a form model writes into its field only in a microtask after that. */
    const settle = (done: () => void) => {
      draw(app);
      afterMicrotasks(() => {
        if (subscriber.closed) return;
        endStep();
        done();
      });
    };
    const finish = () => {
      subscriber.next(isAnswered);
      subscriber.complete();
    };
    const followed =
      (start: Start): Start =>
      (run, ...rest) => {
        isGoingOn = true;

        return start(
          (...args) => {
            if (subscriber.closed) {
              run(...args);

              return;
            }
            startStep();
            afterMicrotasks(() => settle(() => isAnswered && finish()));
            run(...args);
          },
          ...rest,
        );
      };

    subscriber.add(() => endStep());
    startStep();
    // The browser's own answer comes after every listener: Escape empties a search field and closes an auto popover.
    subscriber.add(
      merge(
        fromEvent(view, 'input', { capture: true }).pipe(filter(({ isTrusted }) => isTrusted)),
        fromEvent<ToggleEvent>(box, 'beforetoggle', { capture: true }).pipe(
          filter(({ newState }) => newState === 'closed'),
          takeUntil(canvasTimer$(0)),
        ),
      )
        .pipe(tap(() => (isAnswered = true)))
        .subscribe(),
    );
    subscriber.add(
      keyIsThrough$(event, view)
        .pipe(
          switchMap(() => new Observable<void>((settled) => settle(() => settled.next()))),
          switchMap(() => {
            if (isAnswered) return of(0);

            return isGoingOn ? animationFrames().pipe(take(ANSWER_FRAMES), last()) : canvasTimer$(0);
          }),
        )
        .subscribe(finish),
    );
  });
