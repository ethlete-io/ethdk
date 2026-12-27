import { fromEvent, merge, tap } from 'rxjs';

const HELD_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'keydown'];

let holder: ((event: Event) => boolean) | null = null;

/** Has to run before the canvas listens itself: it forwards every pointer event to the shell and stops it there. */
export const installPointerHold = (window: Window) =>
  merge(...HELD_EVENTS.map((type) => fromEvent(window, type, { capture: true })))
    .pipe(
      tap((event) => {
        if (!holder?.(event)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      }),
    )
    .subscribe();

/** Hands `run` each pointer and key event before the canvas and its pages; one it answers with true reaches nobody else. */
export const holdPointer = (run: (event: Event) => boolean) => {
  holder = run;

  return () => {
    if (holder === run) holder = null;
  };
};
