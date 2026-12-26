import { DOCUMENT } from '@angular/common';
import { DestroyRef, effect, inject, inputBinding, Signal, untracked, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { getFocusableElements, isOnHigherOverlayLayer, resolveOverlayLayer } from '@ethlete/core';
import { delay, filter, fromEvent, Subscription, take, tap } from 'rxjs';
import { keepFocusOnPanelPress } from '../../../internals/panel-press-focus';
import { isTargetInsideOverlayTree } from '../../../overlay/get-closest-overlay';
import { OverlayConfig } from '../../../overlay/overlay-config';
import { injectOverlayManager } from '../../../overlay/overlay-manager';
import { OverlayRef } from '../../../overlay/overlay-ref';
import { OverlayTemplateHostComponent } from '../../../overlay/overlay-template-host.component';

export type AnchoredPanelSurfaceLike = { templateRef: unknown };

export type AnchoredPanelCloseInfo = {
  /** A deliberate pointerdown outside the panel and anchor closed it. */
  byOutsidePointer: boolean;
  /** Focus left the panel and anchor - moved outside, or tabbed past the pane's edge - which closed it. */
  byFocusLeave: boolean;
  /** The pane was presented as a bottom sheet (small viewport) when it closed. */
  fromBottomSheet: boolean;
};

export type AnchoredPanelOverlayRef = OverlayRef<OverlayTemplateHostComponent, unknown>;

export type CreateAnchoredPanelControllerOptions = {
  /** Reconcile gate - while `false`, any mounted panel closes and `open` is forced `false`. */
  canOpen: Signal<boolean>;
  /** The open model the panel mirrors; the controller drives it to `false` on every close. */
  open: WritableSignal<boolean>;
  /** The caller-owned overlay-ref signal the controller writes on mount/close. */
  overlayRef: WritableSignal<AnchoredPanelOverlayRef | null>;
  /** The registered surface template to project into the pane. */
  surface: Signal<AnchoredPanelSurfaceLike | null>;
  /** The element the pane anchors to (and whose pointerdowns must not count as "outside"). */
  anchor: () => HTMLElement | null | undefined;
  /**
   * Builds the per-control overlay config (strategies, panel class, escape/focus flags). Leave
   * `bindings` out and the controller renders the surface template with `context`.
   */
  config: (input: { origin: HTMLElement | undefined; templateRef: unknown }) => OverlayConfig;
  /** Extra template context for the surface, next to the `close` function the controller always provides. */
  context?: () => Record<string, unknown>;
  /** Runs after the surface is resolved but before the pane mounts (e.g. reset browse state). */
  onBeforeMount?: () => void;
  /** Runs right after the pane mounts (e.g. seed focus, emit `opened`). */
  onMounted?: (overlayRef: AnchoredPanelOverlayRef) => void;
  /** Runs when a close begins, before the leave animation (e.g. clear a search query). */
  onBeforeClosed?: () => void;
  /** Runs once the pane is gone (e.g. restore focus to the field). */
  onAfterClosed?: (info: AnchoredPanelCloseInfo) => void;
  /** An extra document `keydown` listener installed while the panel is open (e.g. select's Escape). */
  onDocumentKeydown?: (event: KeyboardEvent) => void;
  /** Dev-mode handler for a mount attempted without a registered surface. */
  onMissingSurface?: () => void;
};

/**
 * The anchored/bottom-sheet panel machinery shared by the field controls that open a templated
 * overlay from a trigger (`select`, `cascader`, and the date and colour pickers through their
 * overlay helpers). Everything control-specific - the overlay config and the mount/close
 * side effects - is supplied via the hooks. Call in an injection context.
 */
export const createAnchoredPanelController = (options: CreateAnchoredPanelControllerOptions) => {
  const overlayManager = injectOverlayManager();
  const documentRef = inject(DOCUMENT);
  const destroyRef = inject(DestroyRef);

  const overlayRef = options.overlayRef;

  let interactionListenersCleanup: (() => void) | null = null;
  let documentKeydownSubscription: Subscription | null = null;
  let closedByOutsidePointer = false;
  let closedByFocusLeave = false;
  let closedFromBottomSheet = false;
  let destroyed = false;

  const detachInteractionListeners = () => {
    interactionListenersCleanup?.();
    interactionListenersCleanup = null;
  };

  const syncDocumentKeydownListener = (active: boolean) => {
    if (!active || !options.onDocumentKeydown) {
      documentKeydownSubscription?.unsubscribe();
      documentKeydownSubscription = null;

      return;
    }

    documentKeydownSubscription ??= fromEvent<KeyboardEvent>(documentRef, 'keydown').subscribe(
      options.onDocumentKeydown,
    );
  };

  const isOutsideThePanel = (target: Node) => {
    const pane = overlayRef()?.elements?.paneElement;

    // A target inside this panel - or inside a nested popover it opened (a select body, menu,
    // tooltip; those mount as sibling panes in the overlay root, not DOM descendants) - must not
    // count as "outside", otherwise reaching the child popover closes this panel.
    if (pane && isTargetInsideOverlayTree({ target, rootPane: pane, openOverlays: overlayManager.openOverlays() })) {
      return false;
    }

    if (options.anchor()?.contains(target)) {
      return false;
    }

    return !isOnHigherOverlayLayer(target, resolveOverlayLayer(pane ?? options.anchor()));
  };

  const requestClose = () => {
    if (options.open()) {
      options.open.set(false);
    } else {
      overlayRef()?.close();
    }
  };

  const isTabPastThePaneEdge = (event: KeyboardEvent, pane: HTMLElement) => {
    if (event.key !== 'Tab' || event.defaultPrevented) {
      return false;
    }

    const focusable = getFocusableElements(pane, documentRef);
    const edge = event.shiftKey ? focusable[0] : focusable[focusable.length - 1];

    return !!edge && event.target === edge;
  };

  const findTabStopBesideTheAnchor = (event: KeyboardEvent, pane: HTMLElement) => {
    const anchor = options.anchor();

    if (!anchor) {
      return undefined;
    }

    const relation = event.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
    const tabStops = getFocusableElements(documentRef.body, documentRef).filter(
      (element) =>
        !anchor.contains(element) &&
        !element.contains(anchor) &&
        !pane.contains(element) &&
        !!(anchor.compareDocumentPosition(element) & relation),
    );

    return event.shiftKey ? tabStops.at(-1) : tabStops[0];
  };

  const moveFocusBesideTheAnchor = (event: KeyboardEvent, pane: HTMLElement) => {
    const tabStop = findTabStopBesideTheAnchor(event, pane);

    if (!tabStop) {
      return false;
    }

    event.preventDefault();
    closedByFocusLeave = true;
    tabStop.focus();

    if (options.open()) {
      requestClose();
    }

    return true;
  };

  const attachInteractionListeners = () => {
    detachInteractionListeners();

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof Element) || !isOutsideThePanel(target)) {
        return;
      }

      closedByOutsidePointer = true;
      requestClose();
    };

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;

      // a press on a disabled button fires no mousedown to prevent, yet moves focus to the pane's wrapper
      if (target === overlayRef()?.elements?.hostElement && !closedByOutsidePointer) {
        if (event.relatedTarget instanceof HTMLElement) {
          event.relatedTarget.focus({ preventScroll: true });
        }

        return;
      }

      if (!(target instanceof Element) || !isOutsideThePanel(target)) {
        return;
      }

      closedByFocusLeave = true;
      requestClose();
    };

    const subscriptions: Subscription[] = [
      fromEvent<PointerEvent>(documentRef, 'pointerdown', { capture: true }).subscribe(onPointerDown),
      fromEvent<FocusEvent>(documentRef, 'focusin', { capture: true }).subscribe(onFocusIn),
    ];

    const pane = overlayRef()?.elements?.paneElement;

    if (pane) {
      subscriptions.push(
        fromEvent<MouseEvent>(pane, 'mousedown')
          .pipe(tap((event) => keepFocusOnPanelPress(event, pane)))
          .subscribe(),
        fromEvent<KeyboardEvent>(pane, 'keydown')
          .pipe(
            filter((event) => isTabPastThePaneEdge(event, pane) && !moveFocusBesideTheAnchor(event, pane)),
            // one task later: closing inside the keydown would tear the pane down before the browser
            // performs the Tab, and focus would fall to the document instead of the next tab stop
            delay(0),
            tap(() => {
              closedByFocusLeave = true;
              requestClose();
            }),
          )
          .subscribe(),
      );
    }

    interactionListenersCleanup = () => subscriptions.forEach((subscription) => subscription.unsubscribe());
  };

  const mountOverlay = () => {
    const surface = options.surface();

    if (!surface) {
      // before the hook: a dev-mode hook throws
      options.open.set(false);
      options.onMissingSurface?.();

      return;
    }

    options.onBeforeMount?.();

    const config = options.config({ origin: options.anchor() ?? undefined, templateRef: surface.templateRef });
    const currentRef = overlayManager.open<OverlayTemplateHostComponent>(OverlayTemplateHostComponent, {
      ...config,
      bindings: config.bindings ?? [
        inputBinding('template', () => surface.templateRef),
        inputBinding('context', () => ({ close: requestClose, ...options.context?.() })),
      ],
    });

    overlayRef.set(currentRef);
    options.onMounted?.(currentRef);
    attachInteractionListeners();

    // sync the open model as soon as any close begins so aria-expanded flips before the leave animation
    currentRef
      .beforeClosed()
      .pipe(
        take(1),
        tap(() => {
          if (overlayRef() !== currentRef || destroyed) {
            return;
          }

          detachInteractionListeners();
          syncDocumentKeydownListener(false);

          // read while the pane still exists - afterClosed fires after its removal
          closedFromBottomSheet =
            currentRef.elements?.paneElement?.classList.contains('et-overlay--bottom-sheet') ?? false;

          options.onBeforeClosed?.();

          if (options.open()) {
            options.open.set(false);
          }
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe();

    currentRef
      .afterClosed()
      .pipe(
        take(1),
        tap(() => {
          if (overlayRef() !== currentRef || destroyed) {
            return;
          }

          overlayRef.set(null);

          const info: AnchoredPanelCloseInfo = {
            byOutsidePointer: closedByOutsidePointer,
            byFocusLeave: closedByFocusLeave,
            fromBottomSheet: closedFromBottomSheet,
          };

          closedByOutsidePointer = false;
          closedByFocusLeave = false;
          closedFromBottomSheet = false;
          options.onAfterClosed?.(info);
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe();
  };

  effect(() => {
    const canOpen = options.canOpen();
    const shouldBeOpen = options.open();
    const currentRef = overlayRef();

    // keyed to the open model, not the mounted pane: a reopen during the previous pane's leave
    // animation mounts only after it, and the open state must receive keys in that window
    untracked(() => syncDocumentKeydownListener(canOpen && shouldBeOpen));

    if (!canOpen) {
      if (currentRef) {
        untracked(() => currentRef.close());
      }

      if (shouldBeOpen) {
        untracked(() => options.open.set(false));
      }

      return;
    }

    if (shouldBeOpen && !currentRef) {
      untracked(() => mountOverlay());

      return;
    }

    if (!shouldBeOpen && currentRef) {
      untracked(() => currentRef.close());
    }
  });

  destroyRef.onDestroy(() => {
    // the host's models and outputs are already destroyed here, so the close must not write them
    destroyed = true;
    detachInteractionListeners();
    syncDocumentKeydownListener(false);
    overlayRef()?.close();
  });

  return {
    /** Closes the pane. */
    close: () => overlayRef()?.close(),
    /** Closes the pane as a focus leave, so `onAfterClosed` does not pull focus back to the field. */
    closeByFocusLeave: () => {
      if (!overlayRef()) {
        return;
      }

      closedByFocusLeave = true;
      requestClose();
    },
  };
};
