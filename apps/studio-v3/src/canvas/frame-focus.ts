import { DestroyRef, DOCUMENT, inject } from '@angular/core';
import { injectRenderer } from '@ethlete/core';
import { frameBoxOf } from '../app/sheet-trigger.directive';

/** A page's own `focus()` or `show()` would take the keys from the chat: only the page in use gets the focus, and only while the person is in the canvas. */
export const keepFocusOutOfFrames = () => {
  const renderer = injectRenderer();
  const document = inject(DOCUMENT);
  const isHeld = (element: Element) => {
    const box = frameBoxOf(element);

    return !!box && !(box.hasAttribute('data-screen') && document.hasFocus());
  };
  const guard = (prototype: HTMLElement | SVGElement) => {
    const native = prototype.focus;
    Object.assign(prototype, {
      focus(this: HTMLElement | SVGElement, options?: FocusOptions) {
        if (!isHeld(this)) native.call(this, options);
      },
    });

    return () => Object.assign(prototype, { focus: native });
  };
  const { prototype } = HTMLDialogElement;
  const show = prototype.show;
  const undo = [guard(HTMLElement.prototype), guard(SVGElement.prototype), () => Object.assign(prototype, { show })];

  Object.assign(prototype, {
    show(this: HTMLDialogElement) {
      if (this.open || this.inert || !isHeld(this)) return show.call(this);
      // The browser moves the focus into a dialog it shows, unless the dialog is inert.
      renderer.setProperty(this, 'inert', true);
      try {
        show.call(this);
      } finally {
        renderer.setProperty(this, 'inert', false);
      }
    },
  });
  inject(DestroyRef).onDestroy(() => undo.forEach((step) => step()));
};
