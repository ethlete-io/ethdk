import { DOCUMENT, inject, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { delay, filter, fromEvent, scan } from 'rxjs';

/**
 * Counts the native resets of the form that owns `control`. Read it in the effect that writes the
 * control's text, so the text is written again after the browser cleared it.
 */
export const signalNativeFormResets = (control: () => HTMLInputElement | HTMLTextAreaElement | null): Signal<number> =>
  toSignal(
    // Listening on the document keeps this right when the control moves into another form.
    fromEvent(inject(DOCUMENT), 'reset', { capture: true }).pipe(
      filter((event) => event.target === control()?.form),
      // The browser clears the controls only after the event was dispatched; a microtask still runs before that.
      delay(0),
      scan((count) => count + 1, 0),
    ),
    { initialValue: 0 },
  );
