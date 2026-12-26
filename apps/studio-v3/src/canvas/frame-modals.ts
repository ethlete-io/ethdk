/* eslint-disable ethlete/no-dom-query -- the dialogs are the agent's own markup; no Angular query sees them */
import { DestroyRef, DOCUMENT, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { getFocusableElements, injectRenderer } from '@ethlete/core';
import { filter, from, fromEvent, merge, tap } from 'rxjs';
import { frameBoxOf } from '../app/sheet-trigger.directive';
import { placeFrameScreen } from './frame-screen';

const BACKDROP_EVENTS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
const STYLE_SCOPE = /^_ng(?:host|content)-/u;
const LOWEST_LEVEL = 2_000_000_000;

type FrameModal = {
  dialog: HTMLDialogElement;
  page: HTMLElement;
  backdrop: HTMLElement;
  state: 'open' | 'closing' | 'fading';
};

const modalPages = signal<readonly HTMLElement[]>([]);

export const hasFrameModal = (page: HTMLElement) => modalPages().includes(page);

const pathOf = ({ dialog, page }: FrameModal) => {
  const path: HTMLElement[] = [];
  for (let element = dialog.parentElement; element && element !== page; element = element.parentElement)
    path.push(element);

  return path;
};

/** Where everything around `dialog` is scrolled to; returns the way back there. */
const holdScroll = (dialog: HTMLElement, box: HTMLElement) => {
  const places: (() => void)[] = [];
  for (let element = dialog.parentElement; element && element !== box; element = element.parentElement) {
    const { scrollLeft: left, scrollTop: top } = element;
    const around = element;
    places.push(() => around.scrollTo({ left, top, behavior: 'instant' }));
  }

  return () => places.forEach((goBack) => goBack());
};

/** `position-area` ignores `auto` in insets and margins. */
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

/** The browser's top layer would lay a native modal over all frames, sized by the window. */
export const keepModalsInFrames = () => {
  const renderer = injectRenderer();
  const document = inject(DOCUMENT);
  const destroyRef = inject(DestroyRef);
  const { prototype } = HTMLDialogElement;
  const native = prototype.showModal;
  let open: FrameModal[] = [];
  let undo: (() => void)[] = [];
  const namedTargets = new WeakMap<HTMLButtonElement, string>();

  const release = () => {
    for (const step of undo) step();
    undo = [];
  };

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
      if (modal.state !== 'open') return;
      if (open.slice(index + 1).some((other) => other.page === page && other.state === 'open')) return;
      for (const element of [dialog, ...path])
        for (const sibling of element.parentElement?.children ?? []) {
          if (sibling === element || sibling === backdrop || !(sibling instanceof HTMLElement) || sibling.inert)
            continue;
          renderer.setProperty(sibling, 'inert', true);
          undo.push(() => renderer.setProperty(sibling, 'inert', false));
        }
    });
    modalPages.set(open.map(({ page }) => page));
  };

  const drop = (isDropped: (modal: FrameModal) => boolean) => {
    const closed = open.filter(isDropped);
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
  const isRemoved = ({ dialog, page }: FrameModal) => !dialog.isConnected || !page.contains(dialog);
  const dropClosed = () => {
    drop(isRemoved);
    for (const modal of open) {
      if (modal.dialog.open || modal.state === 'fading') continue;
      modal.state = 'fading';
      const exits = modal.dialog
        .getAnimations()
        .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime));
      from(Promise.allSettled(exits.map(({ finished }) => finished)))
        .pipe(
          tap(() => drop((other) => other === modal)),
          takeUntilDestroyed(destroyRef),
        )
        .subscribe();
    }
  };
  // eslint-disable-next-line ethlete/no-native-observers -- a page can remove an open dialog without closing it; only the DOM shows it
  const observer = new MutationObserver(dropClosed);

  // A browser gives a press on `::backdrop` to the dialog itself.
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
      drop((modal) => modal.dialog === this || isRemoved(modal));
      placeFrameScreen(renderer, box);
      // Order: `show()` moves the focus into the dialog, which fails while an older modal holds it inert.
      release();
      // `show()` scrolls the page to the dialog, which stands in it until it is marked below; a modal never scrolls its page.
      const scrollBack = holdScroll(this, box);
      this.show();
      if (!this.open) return arrange();
      const backdrop = backdropOf(this);
      this.after(backdrop);
      const style = this.computedStyleMap();
      const hasOwnAnchor = style.get('position-anchor')?.toString().startsWith('--');
      const hasArea = style.get('position-area')?.toString() !== 'none';
      renderer.setAttribute(this, 'data-studio-modal', hasOwnAnchor ? (hasArea ? 'area' : 'insets') : 'screen');
      if (!hasOwnAnchor) renderer.setCssProperty(this, 'place-self', placeSelfOf(style));
      scrollBack();
      open.push({ dialog: this, page, backdrop, state: 'open' });
      observer.observe(page, { subtree: true, childList: true, attributeFilter: ['open'] });
      arrange();
    },
  });

  fromEvent<ToggleEvent>(document, 'beforetoggle', { capture: true })
    .pipe(
      filter((event) => event.newState === 'closed'),
      // Order: `close()` gives the focus back right after this event, which fails while that element is inert.
      tap((event) => {
        const closing = open.find(({ dialog }) => dialog === event.target);
        if (!closing) return;
        closing.state = 'closing';
        arrange();
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();

  merge(fromEvent(document, 'click', { capture: true }), fromEvent(document, 'command', { capture: true }))
    .pipe(
      tap((event) => {
        if (event instanceof CommandEvent) {
          if (event.command !== 'show-modal' || !(event.target instanceof HTMLDialogElement)) return;
          event.preventDefault();
          if (!event.target.open) event.target.showModal();

          return;
        }
        const button = event.target instanceof Element && event.target.closest('button');
        const page = button && button.closest('[data-design-host]');
        if (!page) return;
        const id = button.getAttribute('commandfor') || namedTargets.get(button);
        if (!id) return;
        // Setting `commandForElement` empties or removes the attribute, so the next click would find no id.
        namedTargets.set(button, id);
        // Every frame shares one document: the browser would take the first element with this id in any of them.
        button.commandForElement = page.querySelector(`#${CSS.escape(id)}`);
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();

  const newestInUse = () =>
    open.filter(({ page, state }) => state === 'open' && page.closest('[data-screen]')).at(-1)?.dialog;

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
    modalPages.set([]);
    Object.assign(prototype, { showModal: native });
  });

  return {
    escape: () => {
      const newest = newestInUse();
      if (newest && newest.getAttribute('closedby') !== 'none') newest.requestClose();

      return !!newest;
    },
  };
};
