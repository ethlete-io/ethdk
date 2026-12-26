import { computed, DOCUMENT, inject, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { delay, EMPTY, filter, fromEvent, scan, switchMap } from 'rxjs';

/**
 * Counts the native resets of the form that owns `control`. Read it in the effect that writes the
 * control's text, so the text is written again after the browser cleared it.
 */
export const signalNativeFormResets = (
  control: () => HTMLInputElement | HTMLTextAreaElement | null,
): Signal<number> => {
  const document = inject(DOCUMENT);

  return toSignal(
    // Subscribing to the document right here would leak the listener when the directive's constructor throws.
    toObservable(computed(control)).pipe(
      // Listening on the document keeps this right when the control moves into another form.
      switchMap((element) =>
        element
          ? fromEvent(document, 'reset', { capture: true }).pipe(filter((event) => event.target === element.form))
          : EMPTY,
      ),
      // The browser clears the controls only after the event was dispatched; a microtask still runs before that.
      delay(0),
      scan((count) => count + 1, 0),
    ),
    { initialValue: 0 },
  );
};
