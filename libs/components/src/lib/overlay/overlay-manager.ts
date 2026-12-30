import {
  DOCUMENT,
  DestroyRef,
  EnvironmentInjector,
  Binding,
  Type,
  computed,
  inject,
  inputBinding,
  reflectComponentType,
  runInInjectionContext,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, ROUTES, Router } from '@angular/router';
import {
  anchoredOverlayPosition,
  DEFAULT_OVERLAY_LAYER,
  defineRootProvider,
  injectOverlayRuntime,
  isElement,
  OverlayRuntimeAnimationDelegate,
  OverlayRuntimeMountConfig,
  OverlayRuntimeRef,
  resolveOverlayLayer,
  RuntimeError,
  toInjectFn,
  toProvideFn,
} from '@ethlete/core';
import { filter, tap } from 'rxjs';
import { normalizeClassList } from './normalize-class-list';
import { markStackedBottomSheets } from './overlay-sheet-stack';
import { OVERLAY_ERROR_CODES } from './overlay-errors';
import { warnIfOverlayScrollBlockerMissing } from './overlay-scroll-blocker-registry';
import { OverlayConfig } from './overlay-config';
import { OverlayContainerComponent } from './overlay-container.component';
import { OverlayInputs, OverlayTypedConfig } from './overlay-inputs';
import { OVERLAY_HAS_BACKDROP, resolveOverlayHasBackdrop } from './overlay-has-backdrop';
import { OVERLAY_REF, OverlayRef } from './overlay-ref';
import { createOverlayRef, getOverlayRefInternals, OverlayNavigationHoldFactory } from './overlay-ref-internal';
import { isSettledNavigation, readHistoryIndex } from './overlay-settled-history';
import { createOverlayStrategyController } from './strategies/overlay-strategy-controller';
import { resolveOriginElement } from './strategies/resolve-origin-element';

export type OverlayManagerOpenConfig<TComponent extends object = object, TResult = unknown> = OverlayConfig &
  OverlayTypedConfig<TComponent, TResult>;

export type OverlayManager = {
  open: <TComponent extends object, TResult = unknown>(
    component: Type<TComponent>,
    config?: OverlayManagerOpenConfig<TComponent, TResult>,
  ) => OverlayRef<TComponent, TResult>;
  openOverlays: ReturnType<typeof computed<OverlayRef<object, unknown>[]>>;
};

let overlayId = 0;

const isValidOriginElement = (element: Element | null): element is Element => {
  if (!isElement(element)) return false;

  const tagName = element.tagName.toLowerCase();
  return tagName !== 'html' && tagName !== 'body';
};

const resolveOrigin = (origin: Element | Event | null | undefined, document: Document) => {
  if (origin !== undefined) return origin ?? undefined;

  const activeElement = document.activeElement;
  return isValidOriginElement(activeElement) ? activeElement : undefined;
};

const resolveOriginDocument = (origin: Element | Event | null | undefined, fallback: Document) => {
  if (isElement(origin)) return origin.ownerDocument;
  if (origin && origin.target instanceof Node) return origin.target.ownerDocument ?? fallback;

  return fallback;
};

const resolveZIndex = (origin: Element | Event | null | undefined, document: Document) => {
  const resolved = resolveOrigin(origin, document);
  const target = isElement(resolved) ? resolved : resolved?.target;
  const element = isElement(target) ? target : null;

  for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
    if (ancestor.localName === 'et-pip-window') return DEFAULT_OVERLAY_LAYER;
  }

  return resolveOverlayLayer(element);
};

const overlayInputBindings = <TComponent>(
  component: Type<TComponent>,
  inputs: OverlayInputs<TComponent> | undefined,
): Binding[] => {
  if (!inputs) return [];

  const declaredInputs = reflectComponentType(component)?.inputs ?? [];

  return Object.entries(inputs).flatMap(([propName, getter]) => {
    if (!getter) return [];

    const templateName = declaredInputs.find((declared) => declared.propName === propName)?.templateName ?? propName;

    return [inputBinding(templateName, getter as () => unknown)];
  });
};

const resolveTypedConfig = <TComponent extends object, TResult>(
  component: Type<TComponent>,
  typedConfig: OverlayManagerOpenConfig<TComponent, TResult>,
): OverlayConfig => {
  const { inputs, result, ...config } = typedConfig;

  if (!inputs) return config;

  return { ...config, bindings: [...overlayInputBindings(component, inputs), ...(config.bindings ?? [])] };
};

const stripQueryAndFragment = (url: string) => url.split(/[?#]/, 1)[0];

const withOptionalLeaveAnimation = (
  shouldSkipLeaveAnimation: () => boolean,
  delegate?: OverlayRuntimeAnimationDelegate,
): OverlayRuntimeAnimationDelegate => ({
  ...delegate,
  leave: (context) => {
    if (shouldSkipLeaveAnimation()) {
      context.lifecycle.forceLeftState();
    } else if (delegate?.leave) {
      delegate.leave(context);
    } else {
      context.lifecycle.leave();
    }
  },
});

const OVERLAY_MANAGER_DEF = /* @__PURE__ */ defineRootProvider(
  (): OverlayManager => {
    const overlayRuntime = injectOverlayRuntime();
    const injector = inject(EnvironmentInjector);
    const document = inject(DOCUMENT);
    const runtimeToOverlayRef = new WeakMap<OverlayRuntimeRef<object, unknown>, OverlayRef<object, unknown>>();

    const openOverlays = computed(() => {
      return overlayRuntime
        .openEntries()
        .map((runtimeRef) => runtimeToOverlayRef.get(runtimeRef))
        .filter((overlayRef): overlayRef is OverlayRef<object, unknown> => overlayRef !== undefined);
    });

    markStackedBottomSheets(overlayRuntime.openEntries, (runtimeRef) => runtimeToOverlayRef.get(runtimeRef));

    const router = inject(ROUTES, { optional: true }) ? inject(Router) : null;

    let settledHistoryIndex = readHistoryIndex(document);
    let navigationHold: ReturnType<OverlayNavigationHoldFactory> | undefined;
    const enableNavigationHold = (createHold: OverlayNavigationHoldFactory) => {
      if (router) navigationHold ??= runInInjectionContext(injector, () => createHold(router, settledHistoryIndex));
    };

    const closesOnNavigation = ({ config }: OverlayRef<object, unknown>) =>
      config.closeOnNavigation ?? !config.disableClose;

    const closeForNavigation = (overlayRefs: OverlayRef<object, unknown>[]) => {
      for (const overlayRef of overlayRefs) getOverlayRefInternals(overlayRef)?.closeVia('navigation');
    };

    router?.events
      .pipe(
        tap((event) => {
          if (isSettledNavigation(event)) settledHistoryIndex = readHistoryIndex(document);
        }),
        filter((event) => event instanceof NavigationStart),
        filter((event) => stripQueryAndFragment(event.url) !== stripQueryAndFragment(router.url)),
        tap((event) => {
          const closing = () => untracked(openOverlays).filter(closesOnNavigation);
          const asking = untracked(openOverlays).filter((overlayRef) => {
            const internals = getOverlayRefInternals(overlayRef);

            return (
              (closesOnNavigation(overlayRef) || internals?.isClosedByUrl()) &&
              untracked(() => internals?.openNavigationChecks().length)
            );
          });

          if (!navigationHold || (!asking.length && !navigationHold.isAsking())) {
            closeForNavigation(closing());

            return;
          }

          navigationHold.hold(event.id, () => {
            const checks = asking
              .reverse()
              .flatMap((overlayRef) => getOverlayRefInternals(overlayRef)?.openNavigationChecks() ?? []);

            // Started together, all checks share the one confirm of the unsaved-changes coordinator.
            return Promise.all(checks.map((check) => check.ask())).then((answers) => {
              const mayLeave = answers.every(Boolean);

              if (mayLeave) closeForNavigation([...new Set([...closing(), ...asking])]);

              return mayLeave;
            });
          });
        }),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe();

    const open = <TComponent extends object, TResult = unknown>(
      component: Type<TComponent>,
      typedConfig: OverlayManagerOpenConfig<TComponent, TResult> = {},
    ) => {
      const config = resolveTypedConfig(component, typedConfig);

      if (ngDevMode && config.mode !== 'non-modal' && !config.passive && !config.container) {
        warnIfOverlayScrollBlockerMissing(document);
      }

      if (config.strategies) {
        return openWithStrategies<TComponent, TResult>(component, config);
      }

      if (ngDevMode && (config.directives?.length || config.customAnimated)) {
        throw new RuntimeError(
          OVERLAY_ERROR_CODES.STRATEGY_ONLY_OPTION,
          `[Overlay] \`${config.directives?.length ? 'directives' : 'customAnimated'}\` only applies to an overlay opened with \`strategies\`. Add a strategy (e.g. \`strategies: () => [{ strategy: dialogOverlayStrategy() }]\`) or remove the option.`,
        );
      }

      const id = config.id ?? `et-overlay-${++overlayId}`;
      const { ref: overlayRef, internals } = createOverlayRef<TComponent, TResult>(config, enableNavigationHold);
      const modal = config.mode !== 'non-modal';
      const role = config.role ?? (modal ? 'dialog' : undefined);
      const disableClose = config.disableClose ?? false;
      const originElement = resolveOriginElement(config.origin);
      const positionStrategy = originElement
        ? anchoredOverlayPosition({ referenceElement: originElement })
        : {
            kind: 'center' as const,
          };
      const mountConfig: OverlayRuntimeMountConfig<TComponent> = {
        id,
        component,
        document: resolveOriginDocument(config.origin, document),
        zIndex: config.zIndex ?? resolveZIndex(config.origin, document),
        container: config.container,
        viewContainerRef: config.viewContainerRef,
        injector: config.injector,
        providers: [{ provide: OVERLAY_REF, useValue: overlayRef }, ...(config.providers ?? [])],
        bindings: config.bindings,
        role,
        positionStrategy,
        animationDelegate: withOptionalLeaveAnimation(internals.shouldSkipLeaveAnimation),
        hasBackdrop: resolveOverlayHasBackdrop(config),
        modal,
        autoFocus: config.autoFocus,
        restoreFocus: config.restoreFocus,
        closeOnEscape: disableClose ? false : (config.closeOnEscape ?? true),
        closeOnOutsidePointer: disableClose ? false : (config.closeOnOutsidePointer ?? true),
        passive: config.passive,
        ariaDescribedBy: config.ariaDescribedBy,
        ariaLabelledBy: config.ariaLabelledBy,
        ariaLabel: config.ariaLabel,
        hostClass: normalizeClassList(config.hostClass),
        backdropClass: normalizeClassList(config.backdropClass),
        paneClass: normalizeClassList(config.panelClass),
      };

      overlayRuntime.mount<TComponent, TResult>(mountConfig, (runtimeRef) => {
        internals.attachRuntime(runtimeRef, injector);
        runtimeToOverlayRef.set(
          runtimeRef as OverlayRuntimeRef<object, unknown>,
          overlayRef as OverlayRef<object, unknown>,
        );
      });

      return overlayRef;
    };

    const openWithStrategies = <TComponent extends object, TResult = unknown>(
      component: Type<TComponent>,
      config: OverlayConfig,
    ) => {
      const id = config.id ?? `et-overlay-${++overlayId}`;
      const resolvedConfig: OverlayConfig = {
        ...config,
        id,
        origin: resolveOrigin(config.origin, document),
      };

      const { ref: overlayRef, internals } = createOverlayRef<TComponent, TResult>(
        resolvedConfig,
        enableNavigationHold,
      );
      const controller = createOverlayStrategyController(resolvedConfig, injector);
      internals.attachLayout(controller.layout);
      internals.attachSizing(controller);
      const modal = resolvedConfig.mode !== 'non-modal';
      const role = resolvedConfig.role ?? (modal ? 'dialog' : undefined);
      const disableClose = resolvedConfig.disableClose ?? false;

      try {
        const mountConfig: OverlayRuntimeMountConfig<OverlayContainerComponent> = {
          id,
          component: OverlayContainerComponent,
          document: resolveOriginDocument(resolvedConfig.origin, document),
          zIndex: resolvedConfig.zIndex ?? resolveZIndex(resolvedConfig.origin, document),
          container: resolvedConfig.container,
          viewContainerRef: resolvedConfig.viewContainerRef,
          injector: resolvedConfig.injector,
          providers: [
            { provide: OVERLAY_REF, useValue: overlayRef },
            { provide: OVERLAY_HAS_BACKDROP, useValue: controller.hasBackdrop },
            ...(resolvedConfig.providers ?? []),
          ],
          bindings: [
            inputBinding('component', () => component),
            inputBinding('componentBindings', () => resolvedConfig.bindings),
            inputBinding('componentDirectives', () => resolvedConfig.directives),
            inputBinding('renderArrow', () => controller.renderArrow()),
            inputBinding('renderDragHandle', () => controller.renderDragHandle()),
          ],
          role,
          positionStrategy: controller.initialMountConfig.positionStrategy,
          animationDelegate: withOptionalLeaveAnimation(
            internals.shouldSkipLeaveAnimation,
            controller.initialMountConfig.animationDelegate,
          ),
          hasBackdrop: controller.initialMountConfig.hasBackdrop,
          modal,
          autoFocus: resolvedConfig.autoFocus,
          restoreFocus: resolvedConfig.restoreFocus,
          closeOnEscape: disableClose ? false : (resolvedConfig.closeOnEscape ?? true),
          closeOnOutsidePointer: disableClose ? false : (resolvedConfig.closeOnOutsidePointer ?? true),
          passive: resolvedConfig.passive,
          ariaDescribedBy: resolvedConfig.ariaDescribedBy,
          ariaLabelledBy: resolvedConfig.ariaLabelledBy,
          ariaLabel: resolvedConfig.ariaLabel,
          hostClass: [...normalizeClassList(resolvedConfig.hostClass), ...controller.initialMountConfig.hostClass],
          // the strategy's own backdrop classes are applied by the controller - the backdrop element is
          // re-created when a switch turns it back on, and only the config's classes survive that
          backdropClass: normalizeClassList(resolvedConfig.backdropClass),
          paneClass: [...normalizeClassList(resolvedConfig.panelClass), ...controller.initialMountConfig.paneClass],
        };

        overlayRuntime.mount<OverlayContainerComponent, TResult>(mountConfig, (runtimeRef) => {
          const typedRuntimeRef = runtimeRef as unknown as OverlayRuntimeRef<TComponent, TResult>;

          internals.attachRuntime(typedRuntimeRef, injector);
          internals.attachComponentInstanceOverride(
            () => (runtimeRef.componentInstance()?.contentComponentRef()?.instance as TComponent | null) ?? null,
          );
          controller.attach(
            runtimeRef as OverlayRuntimeRef<object, unknown>,
            overlayRef as OverlayRef<object, unknown>,
          );

          runtimeToOverlayRef.set(
            runtimeRef as OverlayRuntimeRef<object, unknown>,
            overlayRef as OverlayRef<object, unknown>,
          );
        });
      } catch (error) {
        controller.destroy();

        throw error;
      }

      return overlayRef;
    };

    return {
      open,
      openOverlays,
    };
  },
  { name: 'OverlayManager' },
);

export const provideOverlayManager = /* @__PURE__ */ toProvideFn(OVERLAY_MANAGER_DEF);
export const injectOverlayManager = /* @__PURE__ */ toInjectFn(OVERLAY_MANAGER_DEF);
