import {
  ApplicationRef,
  ComponentRef,
  DOCUMENT,
  DestroyRef,
  EnvironmentInjector,
  Injector,
  Signal,
  createEnvironmentInjector,
  createComponent,
  inject,
  signal,
} from '@angular/core';
import { filter, take, tap } from 'rxjs';
import { ANIMATED_LIFECYCLE_TOKEN, animationDebugLog, nextFrame } from '../animations';
import { injectRenderer } from '../providers';
import { defineRootProvider, toInjectFn, toProvideFn } from '../utils';
import {
  applyInitialFocus,
  focusElement,
  focusOverlayTextField,
  isElement,
  isHTMLOrSVGElement,
  ownsActiveElement,
  resolveInitialFocusTarget,
  setupFocusTrap,
} from './overlay-focus';
import { DEFAULT_OVERLAY_LAYER, OVERLAY_LAYER_ATTRIBUTE, isOnHigherOverlayLayer } from './overlay-layer';
import { overlayContains } from './overlay-foreign-layer';
import {
  ignorePointer,
  resetPositioningStyles,
  setBackdropStyles,
  setBaseElementStyles,
  setupPositioning,
} from './overlay-position';
import { OverlayRuntimeRef, createOverlayRuntimeRef } from './overlay-runtime-ref';
import {
  OverlayRuntimeCloseEvent,
  OverlayRuntimeComponentBase,
  OverlayRuntimeMountConfig,
} from './overlay-runtime.types';

export type OverlayRuntime = {
  mount: <TComponent extends object, TResult = unknown>(
    config: OverlayRuntimeMountConfig<TComponent>,
    onMount?: (ref: OverlayRuntimeRef<TComponent, TResult>) => void,
  ) => OverlayRuntimeRef<TComponent, TResult>;
  openEntries: Signal<OverlayRuntimeRef<object, unknown>[]>;
};

const OVERLAY_RUNTIME_DEF = /* @__PURE__ */ defineRootProvider(
  (): OverlayRuntime => {
    const appRef = inject(ApplicationRef);
    const destroyRef = inject(DestroyRef);
    const document = inject(DOCUMENT);
    const environmentInjector = inject(EnvironmentInjector);
    const renderer = injectRenderer();

    const openEntriesState = signal<OverlayRuntimeRef<object, unknown>[]>([]);
    const openEntries = openEntriesState.asReadonly();

    // One runtime root per parent element and stacking level: overlays usually all mount into the
    // app's document body at the default level, but an overlay anchored inside a same-origin pop-up
    // window (config.document) needs a root over there, one opened from inside something that paints
    // above the default level (config.zIndex) needs a root of its own to stack above it, and one with
    // a config.container mounts inside that element.
    const rootElements = new Map<HTMLElement, Map<number, HTMLElement>>();

    // Synchronous teardown for each currently-mounted overlay, run when the runtime's injector is
    // destroyed (app teardown). Registered on mount, removed once the overlay is destroyed normally.
    const mountedTeardowns = new Set<() => void>();
    const armedReopenSwallows = new Set<() => void>();
    const focusRestoreChains = new WeakMap<OverlayRuntimeRef<object, unknown>, (HTMLElement | SVGElement)[]>();

    const resolveFocusRestoreChain = (focused: HTMLElement | SVGElement | null) => {
      if (!focused) return [];

      const owner = openEntriesState().find((entry) => entry.elements.hostElement.contains(focused));

      return [focused, ...((owner && focusRestoreChains.get(owner)) ?? [])];
    };

    const getRootElement = (parent: HTMLElement, zIndex: number) => {
      let documentRoots = rootElements.get(parent);

      if (!documentRoots) {
        documentRoots = new Map<number, HTMLElement>();
        rootElements.set(parent, documentRoots);
      }

      const existingRoot = documentRoots.get(zIndex);
      if (existingRoot) {
        return existingRoot;
      }

      const rootElement = renderer.createElement('div');
      renderer.addClass(rootElement, 'et-overlay-runtime-root');
      // So an overlay opened from inside this root's own content resolves back to the same level
      // instead of dropping to the default one.
      renderer.setAttribute(rootElement, OVERLAY_LAYER_ATTRIBUTE, `${zIndex}`);
      const inContainer = parent !== parent.ownerDocument.body;

      renderer.setStyle(rootElement, {
        position: inContainer ? 'absolute' : 'fixed',
        top: '0',
        left: '0',
        right: '0',
        bottom: '0',
        pointerEvents: 'none',
        zIndex: `${zIndex}`,
        // the overlay host is `position: fixed`; layout containment makes this root its containing
        // block, so the host covers the container instead of the window
        contain: inContainer ? 'layout' : null,
      });
      renderer.appendChild(parent, rootElement);
      documentRoots.set(zIndex, rootElement);

      return rootElement;
    };

    const maybeDestroyRootElements = (parent: HTMLElement) => {
      const documentRoots = rootElements.get(parent);

      if (!documentRoots) {
        return;
      }

      documentRoots.forEach((rootElement, zIndex) => {
        if (openEntriesState().some((entry) => entry.elements.rootElement === rootElement)) {
          return;
        }

        const parentNode = renderer.parentNode(rootElement);
        if (parentNode) {
          renderer.removeChild(parentNode, rootElement);
        }

        documentRoots.delete(zIndex);
      });

      if (!documentRoots.size) {
        rootElements.delete(parent);
      }
    };

    const isTopMost = (overlayRef: OverlayRuntimeRef<object, unknown>) => {
      let topMost: OverlayRuntimeRef<object, unknown> | null = null;
      let topMostLayer = -Infinity;

      for (const entry of openEntriesState()) {
        if (entry.config.passive || entry.state() === 'closing' || entry.state() === 'closed') continue;

        const entryLayer = entry.config.zIndex ?? DEFAULT_OVERLAY_LAYER;

        if (entryLayer >= topMostLayer) {
          topMost = entry;
          topMostLayer = entryLayer;
        }
      }

      return topMost === overlayRef;
    };

    const getAnimatedLifecycle = (componentRef: ReturnType<typeof createComponent>) => {
      const componentLifecycle = (componentRef.instance as OverlayRuntimeComponentBase).animatedLifecycle?.();

      if (componentLifecycle) {
        return componentLifecycle;
      }

      return componentRef.injector.get(ANIMATED_LIFECYCLE_TOKEN, null);
    };

    const mount = <TComponent extends object, TResult = unknown>(
      config: OverlayRuntimeMountConfig<TComponent>,
      onMount?: (ref: OverlayRuntimeRef<TComponent, TResult>) => void,
    ) => {
      const targetDocument = config.container?.ownerDocument ?? config.document ?? document;
      const rootParent = config.container ?? targetDocument.body;
      const layer = config.zIndex ?? DEFAULT_OVERLAY_LAYER;
      const root = getRootElement(rootParent, layer);
      const hostElement = renderer.createElement('div');
      const paneElement = renderer.createElement('div');
      const backdropElement = signal<HTMLElement | null>(null);
      const focusRestoreChain = resolveFocusRestoreChain(
        isHTMLOrSVGElement(targetDocument.activeElement) ? targetDocument.activeElement : null,
      );
      const autoFocus = config.autoFocus ?? 'first-tabbable';
      const applyEnteredFocus = () => {
        const activeElement = targetDocument.activeElement;

        if (activeElement !== paneElement && paneElement.contains(activeElement)) {
          return;
        }

        applyInitialFocus(paneElement, autoFocus, targetDocument, hostElement);

        if (config.modal !== false && autoFocus !== false && !hostElement.contains(targetDocument.activeElement)) {
          focusElement(hostElement);
        }
      };
      let currentHasBackdrop = config.hasBackdrop !== false;
      let currentPositionStrategy = config.positionStrategy;

      const activeConfig = () =>
        ({
          ...config,
          positionStrategy: currentPositionStrategy,
          hasBackdrop: currentHasBackdrop,
        }) as OverlayRuntimeMountConfig<object>;

      const createBackdropElement = () => {
        const element = renderer.createElement('div');

        renderer.addClass(element, 'et-overlay-runtime-backdrop');
        setBackdropStyles(element, renderer);
        renderer.setAttribute(element, 'data-overlay-id', config.id);
        (config.backdropClass ?? []).forEach((className) => renderer.addClass(element, className));

        return element;
      };

      renderer.addClass(hostElement, 'et-overlay-runtime-entry');
      setBaseElementStyles(activeConfig(), hostElement, paneElement, renderer);
      renderer.setAttributes(hostElement, {
        'data-overlay-id': config.id,
        role: config.role ?? null,
        tabindex: '-1',
        'aria-modal': config.role ? `${config.modal !== false}` : null,
        'aria-describedby': config.ariaDescribedBy ?? null,
        'aria-labelledby': config.ariaLabelledBy ?? null,
        'aria-label': config.ariaLabel ?? null,
      });

      renderer.addClass(hostElement, ...(config.hostClass ?? []));

      if (currentHasBackdrop) {
        const element = createBackdropElement();

        renderer.appendChild(hostElement, element);
        backdropElement.set(element);
      }

      renderer.appendChild(hostElement, paneElement);
      renderer.appendChild(root, hostElement);

      let backdropPressEmitted = false;

      const onHostClick = (event: MouseEvent) => {
        if (backdropPressEmitted) {
          backdropPressEmitted = false;

          return;
        }

        if (event.target === backdropElement()) {
          overlayRef.emitBackdropClick(event);
        }
      };

      hostElement.addEventListener('click', onHostClick);

      const overlayRef = createOverlayRuntimeRef<TComponent, TResult>(
        config.id,
        { ...config },
        {
          rootElement: root,
          hostElement,
          backdropElement: backdropElement.asReadonly(),
          paneElement,
        },
        (result, source) => beginClose({ result, source }),
      );

      animationDebugLog(`runtime ${config.id}`, 'mount');

      let interactiveCloseReady = false;

      const cleanupFns: Array<() => void> = [];
      const parentInjector = config.injector ?? config.viewContainerRef?.injector ?? environmentInjector;
      const parentEnvironmentInjector = parentInjector.get(EnvironmentInjector, environmentInjector);
      const overlayEnvironmentInjector = createEnvironmentInjector(config.providers ?? [], parentEnvironmentInjector);
      const elementInjector = Injector.create({
        parent: parentInjector,
        // Element DI chains to the opener, so without this the opener's environment injector answers
        // `EnvironmentInjector` from inside the overlay - and a component created through a
        // ViewContainerRef down there (the container's own content component) never sees
        // `config.providers`.
        providers: [{ provide: EnvironmentInjector, useValue: overlayEnvironmentInjector }],
      }) as EnvironmentInjector;

      let componentRef: ComponentRef<TComponent>;

      try {
        componentRef = createComponent(config.component, {
          environmentInjector: overlayEnvironmentInjector,
          elementInjector,
          hostElement: paneElement,
          bindings: config.bindings ?? [],
        });
      } catch (error) {
        elementInjector.destroy();
        overlayEnvironmentInjector.destroy();
        renderer.removeChild(root, hostElement);
        maybeDestroyRootElements(rootParent);

        throw error;
      }

      // pane classes are applied after component creation - Angular replaces the host
      // element's class attribute with the component's static host class on creation
      renderer.addClass(paneElement, 'et-overlay-runtime-pane', ...(config.paneClass ?? []));

      appRef.attachView(componentRef.hostView);
      overlayRef.attachComponentRef(componentRef);
      overlayRef.markBeforeOpened();

      focusRestoreChains.set(overlayRef as OverlayRuntimeRef<object, unknown>, focusRestoreChain);
      openEntriesState.update((entries) => [...entries, overlayRef as OverlayRuntimeRef<object, unknown>]);

      let positionCleanup = setupPositioning(
        activeConfig(),
        hostElement,
        paneElement,
        overlayRef as OverlayRuntimeRef<object, unknown>,
        renderer,
      );
      cleanupFns.push(() => positionCleanup());

      const getOriginElement = () =>
        currentPositionStrategy?.kind === 'anchored' && isElement(currentPositionStrategy.referenceElement)
          ? currentPositionStrategy.referenceElement
          : null;

      overlayRef.attachPositionUpdater((strategy) => {
        currentPositionStrategy = strategy;
        positionCleanup();
        resetPositioningStyles(activeConfig(), hostElement, paneElement, renderer);
        positionCleanup = setupPositioning(
          activeConfig(),
          hostElement,
          paneElement,
          overlayRef as OverlayRuntimeRef<object, unknown>,
          renderer,
        );
      });

      overlayRef.attachBackdropUpdater((hasBackdrop) => {
        if (hasBackdrop === currentHasBackdrop) {
          return;
        }

        currentHasBackdrop = hasBackdrop;

        if (hasBackdrop) {
          const element = createBackdropElement();

          renderer.insertBefore(hostElement, element, paneElement);
          backdropElement.set(element);
        } else {
          const element = backdropElement();

          if (element) {
            renderer.removeChild(hostElement, element);
            backdropElement.set(null);
          }
        }

        renderer.setStyle(hostElement, { pointerEvents: hasBackdrop ? 'auto' : 'none' });
      });

      const destroyMountedOverlay = (closeEvent: OverlayRuntimeCloseEvent<TResult>) => {
        animationDebugLog(`runtime ${config.id}`, `destroy (source "${closeEvent.source}")`);

        // Read before teardown: removing the host element moves focus to the body, which would make
        // every close look like the overlay still owned it.
        const overlayStillOwnsFocus = ownsActiveElement(hostElement, targetDocument);

        cleanupFns.forEach((cleanup) => cleanup());

        // On app teardown the ApplicationRef is destroyed before this runs; detaching then warns NG0406.
        if (!appRef.destroyed) {
          appRef.detachView(componentRef.hostView);
        }
        componentRef.destroy();

        // Angular does not own this injector, so nothing else tears down what the overlay's own
        // providers registered on it - their `DestroyRef` hooks and effects would outlive the overlay.
        if (!elementInjector.destroyed) {
          elementInjector.destroy();
        }
        overlayEnvironmentInjector.destroy();

        const parentNode = renderer.parentNode(hostElement);
        if (parentNode) {
          renderer.removeChild(parentNode, hostElement);
        }

        openEntriesState.update((entries) => entries.filter((entry) => entry !== overlayRef));
        maybeDestroyRootElements(rootParent);

        if (config.restoreFocus !== false && overlayStillOwnsFocus) {
          for (const element of focusRestoreChain) {
            if (!element.isConnected) continue;

            element.focus({ preventScroll: true });

            if (element.contains(targetDocument.activeElement)) break;
          }
        }

        overlayRef.finishClose(closeEvent);
      };

      // Allows the runtime to synchronously destroy this overlay on app teardown, bypassing the
      // async leave animation (whose completion callback would never fire once the app is gone).
      const forceTeardown = () => {
        const closeEvent = { result: undefined, source: 'api' } as const;
        overlayRef.beginClose(closeEvent);
        destroyMountedOverlay(closeEvent);
      };
      mountedTeardowns.add(forceTeardown);
      cleanupFns.push(() => mountedTeardowns.delete(forceTeardown));

      const beginClose = (closeEvent: OverlayRuntimeCloseEvent<TResult>) => {
        if (!overlayRef.beginClose(closeEvent)) {
          return;
        }

        const lifecycle = getAnimatedLifecycle(componentRef);

        animationDebugLog(
          `runtime ${config.id}`,
          `close requested (source "${closeEvent.source}", lifecycle state "${lifecycle?.state() ?? 'none'}", delegate ${config.animationDelegate?.leave ? 'yes' : 'no'})`,
        );

        // The reference element is gone - there is nothing left to animate away from, so tear the
        // overlay down synchronously instead of playing a leave transition from a stale position.
        if (!lifecycle || closeEvent.source === 'reference-detached') {
          destroyMountedOverlay(closeEvent);

          return;
        }

        if (config.modal === false && !currentHasBackdrop) ignorePointer(paneElement, renderer);

        if (config.animationDelegate?.leave) {
          config.animationDelegate.leave({ lifecycle, elements: overlayRef.elements, closeEvent });
        } else {
          lifecycle.leave();
        }

        lifecycle.state$
          .pipe(
            filter((state) => state === 'left'),
            take(1),
            tap(() => destroyMountedOverlay(closeEvent)),
          )
          .subscribe();
      };

      const closeOnEscape = config.closeOnEscape ?? true;
      if (closeOnEscape) {
        const captureTarget = targetDocument.defaultView ?? targetDocument;
        let capturedEvent: Event | null = null;
        const onKeyDownCapture = (event: Event) => {
          capturedEvent = event;
        };

        const onKeyDown = (event: KeyboardEvent) => {
          if (
            event !== capturedEvent ||
            event.key !== 'Escape' ||
            event.defaultPrevented ||
            !isTopMost(overlayRef as OverlayRuntimeRef<object, unknown>)
          ) {
            return;
          }

          event.preventDefault();
          overlayRef.close(undefined, 'escape');
        };

        // bubble phase so content inside the overlay can preventDefault or stopPropagation an Escape first;
        // only keydowns seen by the capture listener count, so the keydown that mounted the overlay cannot close it
        captureTarget.addEventListener('keydown', onKeyDownCapture, true);
        targetDocument.addEventListener('keydown', onKeyDown);
        cleanupFns.push(() => {
          captureTarget.removeEventListener('keydown', onKeyDownCapture, true);
          targetDocument.removeEventListener('keydown', onKeyDown);
        });
      }

      // Registered before the close listeners: a press that closes the overlay completes the stream
      // (and may remove the host before its click), so the press itself has to emit first.
      const onBackdropPress = (event: PointerEvent) => {
        backdropPressEmitted = event.target === backdropElement();

        if (backdropPressEmitted) {
          overlayRef.emitBackdropClick(event);
        }
      };

      targetDocument.addEventListener('pointerdown', onBackdropPress, true);
      cleanupFns.push(() => targetDocument.removeEventListener('pointerdown', onBackdropPress, true));

      if (config.modal !== false) {
        const onEnteringActivation = (event: KeyboardEvent) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          if (overlayRef.state() !== 'mounting' || !isTopMost(overlayRef as OverlayRuntimeRef<object, unknown>)) return;

          const target = event.target;
          if (!isElement(target) || overlayContains(paneElement, target)) return;
          if (isOnHigherOverlayLayer(target, layer)) return;

          event.preventDefault();
          event.stopImmediatePropagation();
        };

        // Focus moves into the pane only once it has entered. Until then a repeated Enter or Space still
        // targets the trigger and would open a second overlay.
        targetDocument.addEventListener('keydown', onEnteringActivation, true);
        targetDocument.addEventListener('keyup', onEnteringActivation, true);
        cleanupFns.push(() => {
          targetDocument.removeEventListener('keydown', onEnteringActivation, true);
          targetDocument.removeEventListener('keyup', onEnteringActivation, true);
        });
      }

      const closeOnOutsidePointer = config.closeOnOutsidePointer ?? config.modal === false;
      if (closeOnOutsidePointer) {
        let pressClickClosesOrigin = false;

        const onPointerDown = (event: PointerEvent) => {
          if (!isTopMost(overlayRef as OverlayRuntimeRef<object, unknown>)) {
            return;
          }

          const target = event.target;
          if (!isElement(target) || overlayContains(paneElement, target)) {
            return;
          }

          if (isOnHigherOverlayLayer(target, layer)) {
            return;
          }

          const originElement = getOriginElement();
          const onOrigin = !!originElement && originElement.contains(target);

          if (target === backdropElement() && overlayRef.state() === 'mounting') {
            armPressClickClose();

            return;
          }

          if (!interactiveCloseReady) {
            if (onOrigin) {
              animationDebugLog(`runtime ${config.id}`, 'origin press ignored (enter transition has not started yet)');
            } else {
              animationDebugLog(`runtime ${config.id}`, 'outside press before enter decides on its click');
              armPressClickClose();
            }

            return;
          }

          if (onOrigin && closeOnOutsidePointer === 'except-origin') {
            return;
          }

          if (event.pointerType === 'touch' || event.pointerType === 'pen') {
            armPressClickClose(onOrigin);

            return;
          }

          overlayRef.close(undefined, 'outside-pointer');

          if (originElement && onOrigin) {
            const swallowReopenClick = (clickEvent: MouseEvent) => {
              disarmReopenSwallow();

              if (isElement(clickEvent.target) && originElement.contains(clickEvent.target)) {
                clickEvent.stopImmediatePropagation();
                clickEvent.preventDefault();
              }
            };

            // A press that ends without a click (cancelled, dragged off) must not leave the swallow
            // armed for the next, unrelated click on the origin.
            const disarmReopenSwallow = () => {
              targetDocument.removeEventListener('click', swallowReopenClick, true);
              targetDocument.removeEventListener('pointerdown', disarmReopenSwallow, true);
              armedReopenSwallows.delete(disarmReopenSwallow);
            };

            targetDocument.addEventListener('click', swallowReopenClick, true);
            targetDocument.addEventListener('pointerdown', disarmReopenSwallow, true);
            armedReopenSwallows.add(disarmReopenSwallow);
          }
        };

        // A touch or pen press decides on its click: an iOS edge back-swipe delivers a pointerdown on the
        // backdrop but never a click, and must not close the overlay.
        // pointerdown carries no click count, so a press during enter decides on its click: the second
        // click of a double-click that opened the overlay must not close it again, but a single click
        // after a keyboard open must.
        const onPressClick = (event: MouseEvent) => {
          disarmPressClickClose();

          const target = event.target;
          if (!isElement(target) || event.detail > 1 || paneElement.contains(target)) {
            return;
          }

          if (!isTopMost(overlayRef as OverlayRuntimeRef<object, unknown>)) {
            return;
          }

          if (getOriginElement()?.contains(target)) {
            if (!pressClickClosesOrigin) {
              return;
            }

            event.stopImmediatePropagation();
            event.preventDefault();
          }

          overlayRef.close(undefined, 'outside-pointer');
        };

        const disarmPressClickClose = () => {
          targetDocument.removeEventListener('click', onPressClick, true);
          targetDocument.removeEventListener('pointerdown', disarmPressClickClose, true);
        };

        const armPressClickClose = (closesOrigin = false) => {
          disarmPressClickClose();
          pressClickClosesOrigin = closesOrigin;
          targetDocument.addEventListener('click', onPressClick, true);
          targetDocument.addEventListener('pointerdown', disarmPressClickClose, true);
        };

        targetDocument.addEventListener('pointerdown', onPointerDown, true);
        cleanupFns.push(() => {
          targetDocument.removeEventListener('pointerdown', onPointerDown, true);
          disarmPressClickClose();
        });
      }

      cleanupFns.push(
        setupFocusTrap(
          paneElement,
          overlayRef as OverlayRuntimeRef<object, unknown>,
          config.modal !== false,
          isTopMost,
          targetDocument,
        ),
      );

      const cancelEnterFrame = nextFrame(() => {
        if (overlayRef.state() !== 'mounting') {
          animationDebugLog(`runtime ${config.id}`, `enter skipped (state "${overlayRef.state()}" before enter frame)`);

          return;
        }

        const lifecycle = getAnimatedLifecycle(componentRef);
        if (!lifecycle) {
          interactiveCloseReady = true;
          applyEnteredFocus();
          overlayRef.markOpened();

          return;
        }

        animationDebugLog(
          `runtime ${config.id}`,
          `enter (delegate ${config.animationDelegate?.enter ? 'yes' : 'no'}, lifecycle state "${lifecycle.state()}")`,
        );

        const readySubscription = lifecycle.state$
          .pipe(
            filter((state) => state === 'entering' || state === 'entered'),
            take(1),
            tap(() => {
              nextFrame(() => {
                interactiveCloseReady = true;
              });
            }),
          )
          .subscribe();
        cleanupFns.push(() => readySubscription.unsubscribe());

        if (config.animationDelegate?.enter) {
          config.animationDelegate.enter({ lifecycle, elements: overlayRef.elements });
        } else {
          lifecycle.enter();
        }

        const enteredSubscription = lifecycle.state$
          .pipe(
            filter((state) => state === 'entered'),
            take(1),
            tap(() => {
              applyEnteredFocus();
              overlayRef.markOpened();
            }),
          )
          .subscribe();
        cleanupFns.push(() => enteredSubscription.unsubscribe());
      });
      cleanupFns.push(cancelEnterFrame);

      const canMoveFocus = () =>
        overlayRef.state() === 'mounting' && isTopMost(overlayRef as OverlayRuntimeRef<object, unknown>);

      try {
        onMount?.(overlayRef);

        if (
          autoFocus !== false &&
          autoFocus !== 'container' &&
          autoFocus !== 'first-heading' &&
          targetDocument.defaultView?.navigator.userActivation?.isActive &&
          canMoveFocus()
        ) {
          const previousFocus = targetDocument.activeElement;
          componentRef.changeDetectorRef.detectChanges();

          if (canMoveFocus() && targetDocument.activeElement === previousFocus) {
            focusOverlayTextField(paneElement, () =>
              resolveInitialFocusTarget({ paneElement, autoFocus, document: targetDocument }),
            );
          }
        }
      } catch (error) {
        if (overlayRef.state() !== 'closed') forceTeardown();

        throw error;
      }

      return overlayRef;
    };

    destroyRef.onDestroy(() => {
      [...mountedTeardowns].forEach((teardown) => teardown());
      [...armedReopenSwallows].forEach((disarm) => disarm());
      [...rootElements.keys()].forEach((parent) => maybeDestroyRootElements(parent));
    });

    return {
      mount,
      openEntries,
    };
  },
  { name: 'OverlayRuntime' },
);

export const provideOverlayRuntime = /* @__PURE__ */ toProvideFn(OVERLAY_RUNTIME_DEF);
export const injectOverlayRuntime = /* @__PURE__ */ toInjectFn(OVERLAY_RUNTIME_DEF);
