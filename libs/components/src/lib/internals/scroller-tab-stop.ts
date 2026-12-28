import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { getFocusableElements, injectRenderer } from '@ethlete/core';
import { EMPTY, filter, finalize, fromEvent, merge, switchMap, take } from 'rxjs';

/**
 * Keeps Tab from stopping on the host scroll container while something inside it takes the focus. Firefox makes
 * every overflowing scroll container a tab stop unless it carries a negative tabindex; with nothing focusable
 * inside, that stop stays, since the arrow keys scroll from it.
 */
export const skipScrollerTabStop = () => {
  const elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  const scroller = elementRef.nativeElement;
  const renderer = injectRenderer();
  const destroyRef = inject(DestroyRef);

  const skipDuringPress = (document: Document) => {
    if (scroller.hasAttribute('tabindex') || !getFocusableElements(scroller, document).length) return EMPTY;

    const view = document.defaultView;

    renderer.setAttribute(scroller, 'tabindex', '-1');

    // Firefox moves the focus on the keypress, after every keydown handler: a timer is too early, and so is a focusin,
    // since a closing menu focuses its trigger during the keydown.
    return merge(fromEvent(document, 'keyup', { capture: true }), view ? fromEvent(view, 'blur') : EMPTY).pipe(
      take(1),
      // Left in place, the tabindex would let a click focus the scroller and void its `role="presentation"`.
      finalize(() => renderer.removeAttribute(scroller, 'tabindex')),
    );
  };

  afterNextRender(() => {
    const document = scroller.ownerDocument;

    fromEvent<KeyboardEvent>(document, 'keydown', { capture: true })
      .pipe(
        filter((event) => event.key === 'Tab'),
        switchMap(() => skipDuringPress(document)),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe();
  });
};

/** Applies {@link skipScrollerTabStop} to a scroll container in a template. */
@Directive({ selector: '[etSkipScrollerTabStop]' })
export class SkipScrollerTabStopDirective {
  constructor() {
    skipScrollerTabStop();
  }
}
