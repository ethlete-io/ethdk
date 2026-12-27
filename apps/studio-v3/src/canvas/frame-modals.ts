/* eslint-disable ethlete/no-dom-query -- the dialogs are the agent's own markup; no Angular query sees them */
import { DestroyRef, DOCUMENT, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AngularRenderer, getFocusableElements, injectRenderer } from '@ethlete/core';
import {
  animationFrames,
  filter,
  from,
  fromEvent,
  map,
  merge,
  mergeMap,
  Subject,
  switchMap,
  take,
  takeWhile,
  tap,
} from 'rxjs';
import { frameBoxOf } from '../app/sheet-trigger.directive';
import { placeFrameScreen } from './frame-screen';
import {
  Around,
  aroundOf,
  CARRIED_POPOVER,
  CARRIED_TRANSITIONS,
  CarriedPlace,
  carryPopover,
  dropCarried,
  holdSize,
  isCarriedIn,
  placeAtAnchor,
  placeOnScreen,
  standInFor,
  unfitCarriers,
  zoomOf,
} from './popover-carrier';

const BACKDROP_EVENTS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
const STYLE_SCOPE = /^_ng(?:host|content)-/u;
const LOWEST_LEVEL = 2_000_000_000;
const PLACED_POPOVER = 'data-studio-placed';
const OPENING_POPOVER = 'data-studio-opening';
const POPOVER_SOURCE = 'data-studio-source';
const FRAMES_AT_REST = 30;
const STILL = 'data-studio-still';
const AROUND = 'data-studio-around';
const OUT_OF_TOP_LAYER = ['overlay', '0s', 'linear', '100000000s', 'allow-discrete'];
const CARRIED_AT_ONCE = ['', '0s', 'linear', '0s', 'normal'];
const TRANSITION_PARTS = ['property', 'duration', 'timing-function', 'delay', 'behavior'];
/** A comma inside brackets, as in `cubic-bezier()`, ends no entry. */
const LIST_COMMA = /,(?![^(]*\))/u;

type AroundAll = Map<HTMLElement, ReadonlySet<Around>>;
type FrameModal = {
  dialog: HTMLElement;
  page: HTMLElement;
  backdrop: HTMLElement | null;
  state: 'open' | 'closing' | 'fading';
  /** Only of a popover: what its ancestors change while it is open. */
  around: AroundAll | null;
  carried: CarriedPlace | null;
};

const withoutFree = (all: ReadonlySet<Around> | undefined) => all && new Set([...all].filter((one) => one !== 'free'));

const freedOf = (all: AroundAll, elements: readonly HTMLElement[]): AroundAll =>
  new Map(
    [...all].map(([element, own]) => [element, elements.includes(element) ? new Set<Around>([...own, 'free']) : own]),
  );

const isElsewhere = (one: DOMRect, other: DOMRect) =>
  [one.x - other.x, one.y - other.y, one.width - other.width, one.height - other.height].some(
    (far) => Math.abs(far) > 0.01,
  );

const isPopoverPlaced = ({ dialog }: FrameModal) => dialog.hasAttribute(PLACED_POPOVER);
const isStillOpen = (modal: FrameModal) =>
  isPopoverPlaced(modal) ? modal.dialog.matches(':popover-open') : modal.dialog.hasAttribute('open');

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

/** Of two anchors with one name, a browser takes the last. */
const anchorNamed = (page: HTMLElement, { popover, name }: { popover: HTMLElement; name: string }) =>
  [...page.querySelectorAll('*')]
    .reverse()
    .find((element) => !popover.contains(element) && getComputedStyle(element).anchorName.split(', ').includes(name)) ??
  null;

const isTopLayerHold = (animation: Animation) =>
  animation instanceof CSSTransition &&
  animation.transitionProperty === 'overlay' &&
  animation.effect instanceof KeyframeEffect &&
  !!animation.effect.target?.hasAttribute(PLACED_POPOVER);

/** Adds the hold to the transitions of the page, which go on beside it. */
const holdOutOfTopLayer = (renderer: AngularRenderer, popover: HTMLElement) => {
  const carried = popover.hasAttribute(CARRIED_POPOVER) ? CARRIED_TRANSITIONS : [];
  const style = getComputedStyle(popover);
  const lists = TRANSITION_PARTS.map((part) => style.getPropertyValue(`transition-${part}`).split(LIST_COMMA));
  const count = lists[0]?.length ?? 0;
  for (const [index, list] of lists.entries()) {
    const own = Array.from({ length: count }, (_, at) => list[at % list.length]?.trim());
    const value = own.join() === 'none' ? [] : own;
    renderer.setCssProperty(
      popover,
      `--studio-transition-${TRANSITION_PARTS[index]}`,
      [...value, ...carried.map((name) => (index ? CARRIED_AT_ONCE[index] : name)), OUT_OF_TOP_LAYER[index]].join(', '),
    );
  }
};

/** Reads how the page places `popover`, without starting a transition or an animation of the page. */
const placeOfPopover = (
  renderer: AngularRenderer,
  { popover, source }: { popover: HTMLElement; source: HTMLElement | null },
) => {
  const look = (step: string) => {
    renderer.setAttribute(popover, OPENING_POPOVER, step);
    const { top, right, bottom, left, width, height } = getComputedStyle(popover);

    return [top, right, bottom, left, width, height].join();
  };
  if (source) renderer.setAttribute(source, POPOVER_SOURCE, '');
  const own = look('own');
  const style = popover.computedStyleMap();
  const anchor = style.get('position-anchor')?.toString() ?? '';
  const isNamed = anchor.startsWith('--');
  const hasAnchor = isNamed || (!!source && anchor !== 'none');
  const hasArea = style.get('position-area')?.toString() !== 'none';
  const placeSelf = placeSelfOf(style);
  const backdrop = getComputedStyle(popover, '::backdrop');
  const hasBackdrop =
    !/^(?:transparent|rgba\(.*, 0\)|.* \/ 0\))$/u.test(backdrop.backgroundColor) ||
    backdrop.backgroundImage !== 'none' ||
    backdrop.backdropFilter !== 'none';
  const isAtSource = !!source && anchor === 'auto';
  const usesAnchor = (isAtSource ? look('source') : own) !== look('screen');
  if (source) renderer.removeAttribute(source, POPOVER_SOURCE);
  // Order: the page's `@starting-style` counts only for an element that was not drawn before.
  look('hidden');

  const kind = hasAnchor && hasArea ? 'area' : usesAnchor ? 'insets' : 'screen';

  return { kind, placeSelf, hasBackdrop, anchorName: isNamed ? anchor : null };
};

/** The browser's top layer would lay a native modal or popover over all frames, sized by the window. */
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
      for (const [element, all] of modal.around ?? []) {
        const known = (element.getAttribute(AROUND) ?? '').split(' ');
        renderer.setAttribute(element, AROUND, [...new Set([...known, ...all])].join(' ').trim());
        undo.push(() => renderer.removeAttribute(element, AROUND));
      }
      for (const element of modal.around ? [] : path) {
        const { position, zIndex } = getComputedStyle(element);
        const isRaised = zIndex !== 'auto' || position === 'fixed' || position === 'sticky';
        renderer.setAttribute(element, AROUND, isRaised ? 'free raised' : 'free');
        undo.push(() => renderer.removeAttribute(element, AROUND));
      }
      for (const element of [dialog, ...(backdrop ? [backdrop] : []), ...path]) {
        renderer.setCssProperty(element, '--studio-level', `${LOWEST_LEVEL + 2 * index}`);
        undo.push(() => renderer.setCssProperty(element, '--studio-level', null));
      }
      renderer.setAttribute(page, 'data-studio-modal-page', '');
      undo.push(() => renderer.removeAttribute(page, 'data-studio-modal-page'));
      if (modal.state !== 'open' || isPopoverPlaced(modal)) return;
      const isCovered = (other: FrameModal) => other.page === page && other.state === 'open' && !isPopoverPlaced(other);
      if (open.slice(index + 1).some(isCovered)) return;
      for (const element of [dialog, ...path])
        for (const sibling of element.parentElement?.children ?? []) {
          if (sibling === element || sibling === backdrop || !(sibling instanceof HTMLElement) || sibling.inert)
            continue;
          renderer.setProperty(sibling, 'inert', true);
          undo.push(() => renderer.setProperty(sibling, 'inert', false));
        }
    });
    modalPages.set(open.filter((modal) => !isPopoverPlaced(modal)).map(({ page }) => page));
  };

  const drop = (isDropped: (modal: FrameModal) => boolean) => {
    const closed = open.filter(isDropped);
    if (!closed.length) return;
    open = open.filter((modal) => !closed.includes(modal));
    for (const { dialog, backdrop } of closed) {
      backdrop?.remove();
      renderer.removeAttribute(dialog, 'data-studio-modal');
      renderer.removeAttribute(dialog, PLACED_POPOVER);
      dropCarried(renderer, dialog);
      renderer.removeAttribute(dialog, OPENING_POPOVER);
      renderer.setCssProperty(dialog, '--studio-place', null);
      for (const part of TRANSITION_PARTS) renderer.setCssProperty(dialog, `--studio-transition-${part}`, null);
      renderer.setCssProperty(dialog, 'place-self', null);
    }
    arrange();
    if (!open.length) observer.disconnect();
  };
  const isRemoved = ({ dialog, page }: FrameModal) => !dialog.isConnected || !page.contains(dialog);
  const dropClosed = () => {
    drop(isRemoved);
    for (const modal of open) {
      if (isStillOpen(modal) || modal.state === 'fading') continue;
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
  const observer = new MutationObserver(() => {
    dropClosed();
    // Order: a page that moves its elements in every frame draws them in this one, so its popovers follow before that.
    followPages();
    // Order: what was just written here may not count as a change of the page, or the two call each other.
    observer.takeRecords();
    look$.next();
  });

  // A browser gives a press on `::backdrop` to the dialog itself.
  const backdropOf = (dialog: HTMLElement) => {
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

  const drawnOpen = (popover: HTMLElement) => {
    if (popover.getAttribute(OPENING_POPOVER) !== 'drawn') return;
    // Order: the browser takes the popover for not in its top layer only if this reading sees it open and still drawn.
    void getComputedStyle(popover).getPropertyValue('overlay');
    renderer.removeAttribute(popover, OPENING_POPOVER);
    dropClosed();
  };

  const openedByButton$ = new Subject<HTMLElement>();
  openedByButton$
    .pipe(
      mergeMap((popover) =>
        animationFrames().pipe(
          take(1),
          map(() => popover),
        ),
      ),
      tap(drawnOpen),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();

  /** Follows what a page changes around its open popovers; true if anything did. */
  const followPages = () => {
    let isChanged = false;
    for (const modal of open) {
      const { dialog, page, around, carried } = modal;
      const box = frameBoxOf(page);
      if (!around || !box) continue;
      let isGrown = false;
      for (const [element, known] of around) {
        const all = new Set([...known, ...aroundOf(element).all]);
        if (all.size === known.size) continue;
        around.set(element, all);
        isGrown = true;
      }
      if (!carried && isCarriedIn(dialog, page)) {
        for (const [element, known] of around) around.set(element, new Set<Around>([...known, 'free']));
        isGrown = true;
      }
      if (isGrown) arrange();
      const isMoved = !!carried && carryPopover(renderer, { popover: dialog, page, box, place: carried });
      isChanged ||= isGrown || isMoved;
    }

    return isChanged;
  };
  const look$ = new Subject<void>();
  merge(
    look$,
    ...['scroll', 'transitionrun', 'transitionstart', 'animationstart'].map((type) =>
      fromEvent(document, type, { capture: true }),
    ),
  )
    .pipe(
      filter(() => open.some(({ around }) => around)),
      switchMap(() => {
        let resting = 0;

        return animationFrames().pipe(
          tap(() => (resting = followPages() ? 0 : resting + 1)),
          takeWhile(() => resting < FRAMES_AT_REST),
        );
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();

  /** Leaves the ancestors of a popover as the page draws them, and undoes on the popover what they do to it. */
  const placeAmid = ({
    modal,
    box,
    source,
    kind,
    placeSelf,
    anchorName,
    isFixed,
    ownAround,
    holders,
    isFreedByOther,
  }: {
    modal: FrameModal;
    box: HTMLElement;
    source: HTMLElement | null;
    kind: string;
    placeSelf: string;
    anchorName: string | null;
    isFixed: boolean;
    ownAround: AroundAll;
    holders: readonly HTMLElement[];
    isFreedByOther: boolean;
  }) => {
    const { dialog: popover, page } = modal;
    const path = pathOf(modal);
    const isAtSource = kind !== 'screen' && !anchorName;
    if (isAtSource && source) renderer.setAttribute(source, POPOVER_SOURCE, '');
    renderer.setAttribute(popover, OPENING_POPOVER, isAtSource ? 'place source' : 'place');
    const anchor = kind === 'screen' ? null : anchorName ? anchorNamed(page, { popover, name: anchorName }) : source;
    const freed = modal.around;
    const readNow = () => ({ read: popover.getBoundingClientRect(), held: holdSize(renderer, popover) });
    const first = readNow();
    const freedAnchor = anchor?.getBoundingClientRect();
    if (source) renderer.removeAttribute(source, POPOVER_SOURCE);
    const stilled = isFreedByOther ? open.flatMap(({ around }) => [...(around ?? [])].map(([one]) => one)) : holders;
    for (const element of stilled) renderer.setAttribute(element, STILL, '');
    const drawAsPage = () => {
      modal.around = ownAround;
      // Order: the anchor stands at its own place only while no other open popover frees an element around it.
      if (isFreedByOther) release();
      else arrange();
    };
    drawAsPage();
    const zoom = zoomOf(box);
    const readAnchor = anchor?.getBoundingClientRect();
    const readAtAnchor = (own: Element, at: DOMRect) => {
      modal.around = freed;
      arrange();
      const dropStandIn = standInFor(renderer, { anchor: own, name: anchorName, place: at, box });
      renderer.setAttribute(popover, OPENING_POPOVER, 'place source');
      const again = readNow();
      dropStandIn();
      drawAsPage();

      return again;
    };
    // The room beside its anchor sizes a popover, and an anchor in a freed element has other room than in the page.
    const isAway = !!readAnchor && !!freedAnchor && isElsewhere(readAnchor, freedAnchor);
    const { read, held } = isAway && anchor ? readAtAnchor(anchor, readAnchor) : first;
    const from = isFixed && kind === 'screen' ? box : page;
    const { place, rect } =
      anchor && readAnchor
        ? placeAtAnchor({ read, readAnchor, anchor, zoom })
        : placeOnScreen({ read, from, placeSelf: kind === 'screen' ? placeSelf : '', zoom });
    renderer.setAttribute(popover, OPENING_POPOVER, 'own');
    const unfit = unfitCarriers({ popover, page, path, place: rect });
    modal.around = freedOf(ownAround, unfit);
    arrange();
    const isCarried = isCarriedIn(popover, page);
    const isAnchorMoved = !!anchor && Math.hypot(rect.x - first.read.x, rect.y - first.read.y) > zoom / 2;
    if (isCarried || isAnchorMoved) {
      modal.carried = isCarried ? place : placeOnScreen({ read: rect, from: page, placeSelf: '', zoom }).place;
      renderer.setAttribute(popover, CARRIED_POPOVER, held.join(' '));
      carryPopover(renderer, { popover, page, box, place: modal.carried });
    }
    // Order: the page's transitions may count again only once the reading of the reset is over.
    for (const element of stilled) void getComputedStyle(element).transform;
    for (const element of stilled) renderer.removeAttribute(element, STILL);
    if (!modal.carried) dropCarried(renderer, popover);
    renderer.setAttribute(popover, OPENING_POPOVER, 'hidden');
    void getComputedStyle(popover).display;
  };

  const placePopover = (popover: HTMLElement, source: HTMLElement | null) => {
    const page = popover.closest<HTMLElement>('[data-design-host]');
    const box = page && frameBoxOf(page);
    if (!box) return;
    drop((modal) => modal.dialog === popover || isRemoved(modal));
    placeFrameScreen(renderer, box);
    const isFixed = getComputedStyle(popover).position === 'fixed';
    const modal: FrameModal = {
      dialog: popover,
      page,
      backdrop: null,
      state: 'open',
      around: new Map(),
      carried: null,
    };
    const path = pathOf(modal);
    // Order: the page may style an ancestor by its open popover, which counts from here on.
    renderer.setAttribute(popover, OPENING_POPOVER, 'own');
    // Order: what an older popover changed here already is no longer the look of the page.
    const known = new Map(open.flatMap(({ around }) => [...(around ?? [])]));
    const seen = path.map((element) => ({ element, ...aroundOf(element) }));
    const ownAround = new Map(seen.map(({ element, all }) => [element, withoutFree(known.get(element)) ?? all]));
    const isFreedByOther = path.some((element) => known.get(element)?.has('free'));
    const holders = seen
      .filter(({ element, holds }) => holds || known.get(element)?.has('free'))
      .map(({ element }) => element);
    renderer.setCssProperty(popover, '--studio-place', isFixed ? '--studio-screen' : '--studio-page');
    renderer.setAttribute(popover, 'data-studio-modal', 'reading');
    modal.around = freedOf(ownAround, holders);
    open.push(modal);
    // Order: an anchor counts only once nothing around the popover holds it any more.
    arrange();
    const { kind, placeSelf, hasBackdrop, anchorName } = placeOfPopover(renderer, { popover, source });
    if (hasBackdrop) {
      modal.backdrop = backdropOf(popover);
      popover.after(modal.backdrop);
    }
    renderer.setAttribute(popover, 'data-studio-modal', kind);
    if (kind === 'screen') renderer.setCssProperty(popover, 'place-self', placeSelf);
    if (holders.length && !hasBackdrop)
      placeAmid({ modal, box, source, kind, placeSelf, anchorName, isFixed, ownAround, holders, isFreedByOther });
    renderer.setAttribute(popover, OPENING_POPOVER, 'drawn');
    holdOutOfTopLayer(renderer, popover);
    renderer.setAttribute(popover, PLACED_POPOVER, '');
    observer.observe(page, { subtree: true, childList: true, attributeFilter: ['open', 'class', 'style'] });
    arrange();
    look$.next();
    // A popover opened by its button is open only after every listener ran; one opened by a script is seen at once.
    openedByButton$.next(popover);
  };

  const placeOnceItOpens = (
    event: ToggleEvent,
    { popover, source }: { popover: HTMLElement; source: HTMLElement | null },
  ) => {
    // Order: only after the last listener of the page is it known that none prevents the opening.
    fromEvent<ToggleEvent>(popover, 'beforetoggle')
      .pipe(
        take(1),
        filter((last) => last === event && !last.defaultPrevented),
        tap(() => placePopover(popover, source ?? null)),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe();
  };

  let opening: HTMLElement | null = null;
  const openedBy = <T>(popover: HTMLElement, open: () => T) => {
    holdRestingPopover(popover);
    opening = popover;
    try {
      return open();
    } finally {
      opening = null;
      drawnOpen(popover);
    }
  };
  const popovers = HTMLElement.prototype;
  const { showPopover, togglePopover } = popovers;
  Object.assign(popovers, {
    showPopover(this: HTMLElement, ...options: Parameters<typeof showPopover>) {
      return openedBy(this, () => showPopover.apply(this, options));
    },
    togglePopover(this: HTMLElement, ...options: Parameters<typeof togglePopover>) {
      return openedBy(this, () => togglePopover.apply(this, options));
    },
  });

  const animationsOf = Element.prototype.getAnimations;
  const animationsIn = Document.prototype.getAnimations;
  Object.assign(Element.prototype, {
    getAnimations(this: Element, options?: GetAnimationsOptions) {
      return animationsOf.call(this, options).filter((animation) => !isTopLayerHold(animation));
    },
  });
  Object.assign(Document.prototype, {
    getAnimations(this: Document) {
      return animationsIn.call(this).filter((animation) => !isTopLayerHold(animation));
    },
  });
  destroyRef.onDestroy(() => {
    Object.assign(popovers, { showPopover, togglePopover });
    Object.assign(Element.prototype, { getAnimations: animationsOf });
    Object.assign(Document.prototype, { getAnimations: animationsIn });
  });

  merge(
    ...['transitionrun', 'transitioncancel'].map((type) =>
      fromEvent<TransitionEvent>(document, type, { capture: true }),
    ),
  )
    .pipe(
      filter(
        ({ propertyName, target }) =>
          propertyName === 'overlay' && target instanceof Element && target.hasAttribute('data-studio-modal'),
      ),
      tap((event) => event.stopImmediatePropagation()),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();

  fromEvent<ToggleEvent>(document, 'beforetoggle', { capture: true })
    .pipe(
      tap((event) => {
        const { target, newState } = event;
        if (!(target instanceof HTMLElement) || popoverOf(target) === null) return;
        const { source } = event as ToggleEvent & { source?: HTMLElement | null };
        if (newState === 'closed') return;
        // The `show()` of a dialog that is a popover too sends the same event.
        if (target instanceof HTMLDialogElement && !source && opening !== target) return;
        placeOnceItOpens(event, { popover: target, source: source ?? null });
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();

  fromEvent<ToggleEvent>(document, 'toggle', { capture: true })
    .pipe(
      filter(({ target }) => target instanceof Element && target.hasAttribute(PLACED_POPOVER)),
      tap(() => dropClosed()),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();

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
      open.push({ dialog: this, page, backdrop, state: 'open', around: null, carried: null });
      observer.observe(page, { subtree: true, childList: true, attributeFilter: ['open', 'class', 'style'] });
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
    open
      .filter((modal) => modal.state === 'open' && !isPopoverPlaced(modal) && modal.page.closest('[data-screen]'))
      .at(-1)?.dialog;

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
      if (newest instanceof HTMLDialogElement && newest.getAttribute('closedby') !== 'none') newest.requestClose();

      return !!newest;
    },
  };
};

type PopoverKind = 'auto' | 'hint' | 'manual';
type FramePopover = { element: HTMLElement; frame: Element; kind: PopoverKind; parent: FramePopover | null };

const HELD_POPOVER = 'data-studio-popover';
const writtenAttribute = Element.prototype.getAttribute;
const writeAttribute = Element.prototype.setAttribute;
const dropAttribute = Element.prototype.removeAttribute;

const popoverKindOf = (written: string | null): PopoverKind | null => {
  if (written === null) return null;
  const kind = written.toLowerCase();

  return kind === '' || kind === 'auto' ? 'auto' : kind === 'hint' ? 'hint' : 'manual';
};

const isPopoverHeld = (element: Element) =>
  element.hasAttribute(HELD_POPOVER) && writtenAttribute.call(element, 'popover') === 'manual';

const popoverOf = (element: Element) =>
  writtenAttribute.call(element, isPopoverHeld(element) ? HELD_POPOVER : 'popover');

/** Makes `element` manual for the browser, while the page's script still reads and changes the kind it wrote. */
const holdPopover = (element: HTMLElement) => {
  writeAttribute.call(element, HELD_POPOVER, popoverOf(element) ?? '');
  writeAttribute.call(element, 'popover', 'manual');
  const write = (value: string) => {
    if (isPopoverHeld(element)) {
      if (popoverKindOf(value) === popoverKindOf(popoverOf(element)))
        return writeAttribute.call(element, HELD_POPOVER, value);
      if (element.matches(':popover-open')) element.hidePopover();
      dropAttribute.call(element, HELD_POPOVER);
    }
    writeAttribute.call(element, 'popover', value);
  };
  const isPopover = (name: string) => name.toLowerCase() === 'popover';
  Object.defineProperties(element, {
    popover: {
      configurable: true,
      get: () => popoverKindOf(popoverOf(element)),
      set: (value: string | null) => (value === null ? dropAttribute.call(element, 'popover') : write(`${value}`)),
    },
    getAttribute: {
      configurable: true,
      value: (name: string) => (isPopover(name) ? popoverOf(element) : writtenAttribute.call(element, name)),
    },
    setAttribute: {
      configurable: true,
      value: (name: string, value: string) =>
        isPopover(name) ? write(`${value}`) : writeAttribute.call(element, name, value),
    },
  });
};

/** The frame of `element` that shares the document with the others at rest; null in the running prototype. */
const restingFrameOf = (element: Element) => {
  const frame = frameBoxOf(element) ?? element.closest('[data-design-host]');

  return frame?.hasAttribute('data-screen') ? null : (frame ?? null);
};

/** Call before `element` opens: a browser changes no kind while it opens a popover. */
export const holdRestingPopover = (element: Element | null) => {
  if (!(element instanceof HTMLElement) || isPopoverHeld(element) || !restingFrameOf(element)) return;
  const kind = popoverKindOf(popoverOf(element));
  if (kind && kind !== 'manual' && !element.matches(':popover-open')) holdPopover(element);
};

const isPopoverWithin = (popover: FramePopover | null, ancestor: FramePopover) => {
  for (let at = popover; at; at = at.parent) if (at === ancestor) return true;

  return false;
};

/** The browser keeps one auto popover open per document, and all frames share one; here each resting frame keeps its own. */
export const keepPopoversInFrames = () => {
  const document = inject(DOCUMENT);
  const destroyRef = inject(DestroyRef);
  let open: FramePopover[] = [];

  fromEvent<CommandEvent>(document, 'command', { capture: true })
    .pipe(
      tap(({ command, target }) => {
        if (/^(?:show|toggle)-popover$/iu.test(command) && target instanceof Element) holdRestingPopover(target);
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();

  const hide = (isHidden: (popover: FramePopover) => boolean) => {
    for (const popover of open.filter(isHidden).reverse())
      if (popover.element.matches(':popover-open')) popover.element.hidePopover();
    open = open.filter(({ element }) => element.matches(':popover-open'));
  };

  const opens = (event: ToggleEvent, element: HTMLElement) => {
    const frame = restingFrameOf(element);
    if (!frame) return;
    const kind = popoverKindOf(popoverOf(element));
    if (kind === 'manual' || (!kind && !(element instanceof HTMLDialogElement))) return;
    const { source } = event as ToggleEvent & { source?: HTMLElement | null };
    // Order: the browser closes the others after the page could prevent the opening and before the new one shows.
    fromEvent<ToggleEvent>(element, 'beforetoggle')
      .pipe(
        take(1),
        filter((last) => last === event && !last.defaultPrevented),
        tap(() => {
          const parent =
            open
              .filter(
                (other) =>
                  other.frame === frame &&
                  other.element.matches(':popover-open') &&
                  (other.element.contains(element) || (!!source && other.element.contains(source))),
              )
              .at(-1) ?? null;
          hide(
            (other) =>
              other.frame === frame && (kind !== 'hint' || other.kind === 'hint') && !isPopoverWithin(parent, other),
          );
          if (kind) open.push({ element, frame, kind, parent });
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe();
  };

  fromEvent<ToggleEvent>(document, 'beforetoggle', { capture: true })
    .pipe(
      tap((event) => {
        const { target } = event;
        if (!(target instanceof HTMLElement)) return;
        if (event.newState === 'open') return opens(event, target);
        const closing = open.find(({ element }) => element === target);
        if (!closing) return;
        hide((other) => other !== closing && isPopoverWithin(other, closing));
        open = open.filter((other) => other !== closing);
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();
};
