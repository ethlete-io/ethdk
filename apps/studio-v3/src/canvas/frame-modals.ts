/* eslint-disable ethlete/no-dom-query -- the dialogs are the agent's own markup; no Angular query sees them */
import { DestroyRef, DOCUMENT, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { getFocusableElements, injectRenderer } from '@ethlete/core';
import { filter, fromEvent, merge, tap } from 'rxjs';
import { frameBoxOf } from '../app/sheet-trigger.directive';
import { placeFrameScreen } from './frame-screen';

const BACKDROP_EVENTS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
const STYLE_SCOPE = /^_ng(?:host|content)-/u;
const LOWEST_LEVEL = 2_000_000_000;

type FrameModal = { dialog: HTMLDialogElement; page: HTMLElement; backdrop: HTMLElement };

const pathOf = ({ dialog, page }: FrameModal) => {
  const path: HTMLElement[] = [];
  for (let element = dialog.parentElement; element && element !== page; element = element.parentElement)
    path.push(element);

  return path;
};

/** Where the insets and margins of the page put a modal on its screen: `position-area` ignores `auto` in both. */
const placeSelfOf = (style: StylePropertyMapReadOnly) => {
  const isAuto = (name: string) => style.get(name)?.toString() === 'auto';
  const sides = [
    ['top', 'bottom'],
    ['left', 'right'],
  ].map(([start, end]) => {
    if (isAuto(`${start}`)) return isAuto(`${end}`) ? 'stretch' : 'end';
    if (isAuto(`${end}`) || !isAuto(`margin-${start}`)) return 'stretch';

    return isAuto(`margin-${end}`) ? 'center' : 'end';
  });

  return sides.join(' ');
};

/** Opens every native modal of a design inside its own canvas frame: the browser's top layer would lay it over all frames, sized by the window. */
export const keepModalsInFrames = () => {
  const renderer = injectRenderer();
  const document = inject(DOCUMENT);
  const destroyRef = inject(DestroyRef);
  const { prototype } = HTMLDialogElement;
  const native = prototype.showModal;
  let open: FrameModal[] = [];
  let undo: (() => void)[] = [];

  const release = () => {
    for (const step of undo) step();
    undo = [];
  };

  /** Lays the open modals over their pages in the order they opened; only the newest of a page can be used. */
  const arrange = () => {
    release();
    open.forEach((modal, index) => {
      const { dialog, page, backdrop } = modal;
      const path = pathOf(modal);
      for (const element of path) {
        const { position, zIndex } = getComputedStyle(element);
        const isRaised = zIndex !== 'auto' || position === 'fixed' || position === 'sticky';
        renderer.setAttribute(element, 'data-studio-around', isRaised ? 'raised' : '');
        undo.push(() => renderer.removeAttribute(element, 'data-studio-around'));
      }
      for (const element of [dialog, backdrop, ...path]) {
        renderer.setCssProperty(element, '--studio-level', `${LOWEST_LEVEL + 2 * index}`);
        undo.push(() => renderer.setCssProperty(element, '--studio-level', null));
      }
      renderer.setAttribute(page, 'data-studio-modal-page', '');
      undo.push(() => renderer.removeAttribute(page, 'data-studio-modal-page'));
      if (open.slice(index + 1).some((other) => other.page === page)) return;
      for (const element of [dialog, ...path])
        for (const sibling of element.parentElement?.children ?? []) {
          if (sibling === element || sibling === backdrop || !(sibling instanceof HTMLElement) || sibling.inert)
            continue;
          renderer.setProperty(sibling, 'inert', true);
          undo.push(() => renderer.setProperty(sibling, 'inert', false));
        }
    });
  };

  const settle = (isClosed: (modal: FrameModal) => boolean) => {
    const closed = open.filter(isClosed);
    if (!closed.length) return;
    open = open.filter((modal) => !closed.includes(modal));
    for (const { dialog, backdrop } of closed) {
      backdrop.remove();
      renderer.removeAttribute(dialog, 'data-studio-modal');
      renderer.setCssProperty(dialog, 'place-self', null);
    }
    arrange();
    if (!open.length) observer.disconnect();
  };
  const isGone = ({ dialog, page }: FrameModal) => !dialog.open || !dialog.isConnected || !page.contains(dialog);
  // eslint-disable-next-line ethlete/no-native-observers -- a page can remove an open dialog without closing it; only the DOM shows it
  const observer = new MutationObserver(() => settle(isGone));

  /** A click beside a native modal reaches the page as a click on the dialog itself. */
  const backdropOf = (dialog: HTMLDialogElement) => {
    const backdrop = renderer.createElement('studio-backdrop' as 'div');
    for (const name of dialog.getAttributeNames())
      if (STYLE_SCOPE.test(name)) renderer.setAttribute(backdrop, name.replace('_nghost-', '_ngcontent-'), '');
    merge(...BACKDROP_EVENTS.map((type) => fromEvent<MouseEvent>(backdrop, type)))
      .pipe(
        tap((event) => {
          event.stopPropagation();
          const sent = new (event.constructor as typeof MouseEvent)(event.type, event);
          if (!dialog.dispatchEvent(sent) || event.type === 'mousedown') event.preventDefault();
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe();

    return backdrop;
  };

  Object.assign(prototype, {
    showModal(this: HTMLDialogElement) {
      const page = this.closest<HTMLElement>('[data-design-host]');
      const box = page && frameBoxOf(page);
      if (this.open && this.hasAttribute('data-studio-modal')) return;
      // The browser itself throws the error a page expects for a dialog that cannot open.
      if (!box || this.open || !this.isConnected || this.matches(':popover-open')) return native.call(this);
      settle(isGone);
      placeFrameScreen(renderer, box);
      // Order: `show()` moves the focus into the dialog, which fails while an older modal holds it inert.
      release();
      this.show();
      if (!this.open) return arrange();
      const backdrop = backdropOf(this);
      this.after(backdrop);
      renderer.setAttribute(this, 'data-studio-modal', '');
      renderer.setCssProperty(this, 'place-self', placeSelfOf(this.computedStyleMap()));
      open.push({ dialog: this, page, backdrop });
      observer.observe(page, { subtree: true, childList: true, attributeFilter: ['open'] });
      arrange();
    },
  });

  fromEvent<ToggleEvent>(document, 'beforetoggle', { capture: true })
    .pipe(
      filter((event) => event.newState === 'closed'),
      // Order: `close()` gives the focus back right after this event, which fails while that element is inert.
      tap((event) => settle(({ dialog }) => dialog === event.target)),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();
  const newestInUse = () => open.filter(({ page }) => page.closest('[data-operating]')).at(-1)?.dialog;

  fromEvent<KeyboardEvent>(document, 'keydown')
    .pipe(
      filter((event) => event.key === 'Tab' && !event.defaultPrevented),
      tap((event) => {
        const dialog = newestInUse();
        if (!dialog?.contains(document.activeElement)) return;
        const stops = getFocusableElements(dialog, document);
        const [end, start] = event.shiftKey ? [stops.at(0), stops.at(-1)] : [stops.at(-1), stops.at(0)];
        const isLeaving = document.activeElement === end || (event.shiftKey && document.activeElement === dialog);
        if (stops.length && !isLeaving) return;
        event.preventDefault();
        start?.focus();
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();
  destroyRef.onDestroy(() => {
    observer.disconnect();
    Object.assign(prototype, { showModal: native });
  });

  return {
    /** Gives Escape to the newest modal of the frame in use; `false` when it has none. */
    escape: () => {
      const newest = newestInUse();
      if (newest && newest.getAttribute('closedby') !== 'none') newest.requestClose();

      return !!newest;
    },
  };
};
