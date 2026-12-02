import { Location } from '@angular/common';
import { ComponentType } from '@angular/cdk/overlay';
import {
  DestroyRef,
  effect,
  EffectRef,
  inject,
  Injector,
  InputSignal,
  ModelSignal,
  TemplateRef,
  untracked,
  ViewContainerRef,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { injectQueryParam } from '@ethlete/core';
import { tap } from 'rxjs';
import { watchBrowserVisualTransition } from './browser-visual-transition';
import { OverlayConfig, OverlayConsumerConfig } from './overlay-config';
import { injectOverlayManager, OVERLAY_DATA } from './overlay-manager';
import { OverlayRef } from './overlay-ref';

/**
 * @deprecated `@ethlete/cdk` is in maintenance mode. Use the `@ethlete/components` equivalent instead - see https://ethlete-sdk-docs.web.app/cdk/migration, and run `nx g @ethlete/cdk:migrate-from-cdk` to rewrite the mechanical parts. Intent to remove in v6.
 */
export type CreateOverlayHandlerConfig<T, D = unknown> = OverlayConfig<D> & {
  /** The overlay component. Use either this or the `template` property  */
  component?: ComponentType<T>;

  /** The overlay template. Use either this or the `component` property  */
  template?: TemplateRef<T>;
};

/**
 * @deprecated `@ethlete/cdk` is in maintenance mode. Use the `@ethlete/components` equivalent instead - see https://ethlete-sdk-docs.web.app/cdk/migration, and run `nx g @ethlete/cdk:migrate-from-cdk` to rewrite the mechanical parts. Intent to remove in v6.
 */
export type OverlayHandler<T, D = unknown, R = unknown> = {
  /** Open the overlay using a combination of the given configs  */
  open: (config?: OverlayConsumerConfig<D>) => OverlayRef<T, R>;

  /**
   * Returns the typed overlay ref.
   * @throws Error if the overlay ref gets accessed outside of the overlay component or templateRef
   */
  injectOverlayRef: () => OverlayRef<T, R>;

  /**
   * Returns the overlay data.
   * @throws Error if the overlay data gets accessed outside of the overlay component or templateRef
   */
  injectOverlayData: () => D;
};

/**
 * @deprecated `@ethlete/cdk` is in maintenance mode. Use the `@ethlete/components` equivalent instead - see https://ethlete-sdk-docs.web.app/cdk/migration, and run `nx g @ethlete/cdk:migrate-from-cdk` to rewrite the mechanical parts. Intent to remove in v6.
 */
export type CreateOverlayHandlerInnerConfig<R = unknown> = {
  /** A callback function to be executed once the overlay has been closed */
  afterClosed?: (result: R | null) => void;

  /** A callback function to be executed before the overlay is closed */
  beforeClosed?: (result: R | null) => void;

  /** A callback function to be executed once the overlay has been opened */
  afterOpened?: () => void;
};

/**
 * @deprecated `@ethlete/cdk` is in maintenance mode. Use the `@ethlete/components` equivalent instead - see https://ethlete-sdk-docs.web.app/cdk/migration, and run `nx g @ethlete/cdk:migrate-from-cdk` to rewrite the mechanical parts. Intent to remove in v6.
 */
export const createOverlayHandler = <TComponent, TOverlayData = unknown, TOverlayResult = unknown>(
  rootConfig: CreateOverlayHandlerConfig<TComponent, TOverlayData>,
) => {
  const fn = (innerConfig?: CreateOverlayHandlerInnerConfig<TOverlayResult>) => {
    const overlayManager = injectOverlayManager();
    const viewContainerRef = rootConfig.viewContainerRef ?? inject(ViewContainerRef, { optional: true }) ?? undefined;
    const destroyRef = inject(DestroyRef);

    const tpl = rootConfig.component ?? rootConfig.template;

    if (!tpl) {
      throw new Error('Either component or template must be provided');
    }

    const open = (config?: OverlayConsumerConfig<TOverlayData>) => {
      const ref = overlayManager.open<TComponent, TOverlayData, TOverlayResult>(tpl, {
        viewContainerRef,
        ...rootConfig,
        ...config,
      });

      const afterClosedFn = innerConfig?.afterClosed;
      const beforeClosedFn = innerConfig?.beforeClosed;
      const afterOpenedFn = innerConfig?.afterOpened;

      if (afterClosedFn) {
        ref
          .afterClosed()
          .pipe(
            tap((r) => afterClosedFn(r ?? null)),
            takeUntilDestroyed(destroyRef),
          )
          .subscribe();
      }

      if (beforeClosedFn) {
        ref
          .beforeClosed()
          .pipe(
            tap((r) => beforeClosedFn(r ?? null)),
            takeUntilDestroyed(destroyRef),
          )
          .subscribe();
      }

      if (afterOpenedFn) {
        ref
          .afterOpened()
          .pipe(
            tap(() => afterOpenedFn()),
            takeUntilDestroyed(destroyRef),
          )
          .subscribe();
      }

      return ref;
    };

    const injectOverlayRef = () => {
      return inject<OverlayRef<TComponent, TOverlayResult>>(OverlayRef);
    };

    const injectOverlayData = () => {
      return inject<TOverlayData>(OVERLAY_DATA);
    };

    const handler: OverlayHandler<TComponent, TOverlayData, TOverlayResult> = {
      open,
      injectOverlayRef,
      injectOverlayData,
    };

    return handler;
  };

  return fn;
};

/**
 * @deprecated `@ethlete/cdk` is in maintenance mode. Use the `@ethlete/components` equivalent instead - see https://ethlete-sdk-docs.web.app/cdk/migration, and run `nx g @ethlete/cdk:migrate-from-cdk` to rewrite the mechanical parts. Intent to remove in v6.
 */
export type OverlayHandlerWithQueryParamLifecycle<Q = string> = {
  /** Open the overlay using the provided query param value  */
  open: (queryParamValue: Q) => void;

  /** Close the overlay and remove the query param  */
  close: () => void;
};

/**
 * @deprecated `@ethlete/cdk` is in maintenance mode. Use the `@ethlete/components` equivalent instead - see https://ethlete-sdk-docs.web.app/cdk/migration, and run `nx g @ethlete/cdk:migrate-from-cdk` to rewrite the mechanical parts. Intent to remove in v6.
 */
export type CreateOverlayHandlerWithQueryParamLifecycleConfig<T> = Omit<
  OverlayConfig<unknown>,
  'data' | 'closeOnNavigation'
> & {
  /** The overlay component  */
  component: ComponentType<T>;

  /** The query param key to be used for the overlay  */
  queryParamKey: string;
};

/**
 * @deprecated `@ethlete/cdk` is in maintenance mode. Use the `@ethlete/components` equivalent instead - see https://ethlete-sdk-docs.web.app/cdk/migration, and run `nx g @ethlete/cdk:migrate-from-cdk` to rewrite the mechanical parts. Intent to remove in v6.
 */
export const OVERLAY_QUERY_PARAM_INPUT_NAME = 'overlayQueryParam';

/**
 * This handler will automatically open the overlay when the query param is present.
 * The overlay can contain a input or model with the name `overlayQueryParam` to receive the query param value.
 *
 * If you need to transfer more information (eg. a second query param), you need to combine them into a single query param string.
 * You can then split the string inside the overlay component using computed signals.
 *
 * To open the overlay either use the `OverlayHandlerLinkDirective` or call the `.open` method of the returned handler.
 *
 * @deprecated `@ethlete/cdk` is in maintenance mode. Use the `@ethlete/components` equivalent instead - see https://ethlete-sdk-docs.web.app/cdk/migration, and run `nx g @ethlete/cdk:migrate-from-cdk` to rewrite the mechanical parts. Intent to remove in v6.
 */
export const createOverlayHandlerWithQueryParamLifecycle = <
  TComponent,
  TQueryParam extends string = string,
  TResult = unknown,
>(
  config: CreateOverlayHandlerWithQueryParamLifecycleConfig<TComponent>,
) => {
  const handler = createOverlayHandler<TComponent, void, TResult>({ ...config, closeOnNavigation: false });

  let fnCalled = false;
  let router: Router | null = null;

  const updateQueryParam = (value: TQueryParam | null) => {
    const navigation = router?.currentNavigation();

    if (value === null && navigation && !navigation.extractedUrl.queryParamMap.has(config.queryParamKey)) return;

    router?.navigate([], {
      queryParams: {
        [config.queryParamKey]: value,
      },
      queryParamsHandling: 'merge',
    });
  };

  const fn = (innerConfig?: CreateOverlayHandlerInnerConfig<TResult>) => {
    if (fnCalled) {
      throw new Error(
        'The function returned by createOverlayHandlerWithQueryParamLifecycle can only be called once until the caller is destroyed',
      );
    }

    fnCalled = true;

    router = inject(Router);
    const destroyRef = inject(DestroyRef);
    const injector = inject(Injector);
    const overlayHandler = handler({ ...(innerConfig ?? {}) });
    const queryParamValue = injectQueryParam<TQueryParam>(config.queryParamKey);

    let currentOverlayRef: OverlayRef<TComponent, TResult> | null = null;
    let inputSignalEffect: EffectRef | null = null;

    const { browserPlayedTransition, revealOverlay } = watchBrowserVisualTransition({
      router,
      location: inject(Location),
      queryParam: config.queryParamKey,
      getElements: () => {
        const overlay = currentOverlayRef?._cdkRef.overlayRef;
        return [overlay?.hostElement, overlay?.backdropElement];
      },
    });

    destroyRef.onDestroy(() => {
      fnCalled = false;
      router = null;
      cleanup();
    });

    const cleanup = () => {
      inputSignalEffect?.destroy();
      inputSignalEffect = null;
      updateQueryParam(null);
    };

    const getQueryParamInput = () => {
      return (currentOverlayRef?.componentInstance as any)?.[OVERLAY_QUERY_PARAM_INPUT_NAME] as
        ModelSignal<TQueryParam> | InputSignal<TQueryParam> | undefined;
    };

    effect(() => {
      const value = queryParamValue();

      untracked(() => {
        if (value) {
          if (!currentOverlayRef) {
            currentOverlayRef = overlayHandler.open();
            currentOverlayRef
              .beforeClosed()
              .pipe(
                tap(() => cleanup()),
                takeUntilDestroyed(destroyRef),
              )
              .subscribe();

            const inputSignal = getQueryParamInput();

            if (inputSignal) {
              inputSignalEffect = effect(
                () => {
                  const inputVal = inputSignal();

                  untracked(() => {
                    updateQueryParam(inputVal);
                  });
                },
                { injector },
              );
            }
          }

          if (getQueryParamInput()) {
            currentOverlayRef.componentRef?.setInput(OVERLAY_QUERY_PARAM_INPUT_NAME, value);
          }
        } else {
          if (currentOverlayRef) {
            inputSignalEffect?.destroy();
            inputSignalEffect = null;
            if (browserPlayedTransition()) {
              currentOverlayRef._closeWithoutAnimation();
              revealOverlay();
            } else {
              currentOverlayRef.close();
            }
            currentOverlayRef = null;
          }
        }
      });
    });

    const open = (queryParamValue: TQueryParam) => updateQueryParam(queryParamValue);

    const close = () => {
      cleanup();
    };

    const lifecycleHandler: OverlayHandlerWithQueryParamLifecycle<TQueryParam> = {
      open,
      close,
    };

    return lifecycleHandler;
  };

  fn['injectOverlayRef'] = () => handler().injectOverlayRef();
  fn['updateQueryParam'] = (value: TQueryParam) => updateQueryParam(value);

  return fn;
};
