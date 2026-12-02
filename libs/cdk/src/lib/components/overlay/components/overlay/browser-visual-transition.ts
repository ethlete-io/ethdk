import { Location, PopStateEvent } from '@angular/common';
import { DestroyRef, RendererFactory2, RendererStyleFlags2, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  NavigationStart,
  Router,
} from '@angular/router';
import { Subscription, filter, fromEventPattern, tap } from 'rxjs';

export const watchBrowserVisualTransition = (options: {
  router: Router;
  location: Location | null;
  queryParam: string;
  getElements: () => (HTMLElement | null | undefined)[];
  onBrowserRoute?: (route: string) => void;
}) => {
  const { router, location, queryParam, getElements, onBrowserRoute } = options;
  const destroyRef = inject(DestroyRef);
  const renderer = inject(RendererFactory2).createRenderer(null, null);
  let visualTransitionUrl: string | undefined;
  let visualTransitionId: number | undefined;
  let restoreStyles: (() => void)[] = [];

  const revealOverlay = () => {
    restoreStyles.forEach((restore) => restore());
    restoreStyles = [];
  };

  const hideOverlay = () => {
    if (restoreStyles.length) return;

    for (const element of getElements()) {
      if (!element) continue;

      const hiddenStyles = { 'transition-property': 'none', opacity: '0' };
      const previousStyles = Object.keys(hiddenStyles).map((property) => ({
        property,
        value: element.style.getPropertyValue(property),
        priority: element.style.getPropertyPriority(property),
      }));

      for (const [property, value] of Object.entries(hiddenStyles)) {
        renderer.setStyle(element, property, value, RendererStyleFlags2.Important);
      }

      restoreStyles.push(() => {
        if (!element.isConnected) return;

        for (const { property, value, priority } of previousStyles) {
          if (value) {
            const flags = RendererStyleFlags2.DashCase | (priority ? RendererStyleFlags2.Important : 0);
            renderer.setStyle(element, property, value, flags);
          } else {
            renderer.removeStyle(element, property, RendererStyleFlags2.DashCase);
          }
        }
      });
    }
  };

  fromEventPattern<PopStateEvent>(
    (listener) => location?.subscribe(listener),
    (_, subscription?: Subscription) => subscription?.unsubscribe(),
  )
    .pipe(
      filter((event) => event.type === 'popstate'),
      tap((event) => {
        const target =
          event.hasUAVisualTransition === true && event.url !== undefined ? router.parseUrl(event.url) : null;
        visualTransitionUrl = target ? router.serializeUrl(target) : undefined;

        // Angular schedules popstate navigation in a timer, so the first paint can precede NavigationStart.
        const currentParams = router.routerState.snapshot.root.queryParamMap;
        const targetRoute = target?.queryParamMap.get(queryParam);

        if (targetRoute && currentParams.get(queryParam)) onBrowserRoute?.(targetRoute);

        if (target && !target.queryParamMap.get(queryParam) && currentParams.get(queryParam)) {
          hideOverlay();
        } else {
          revealOverlay();
        }
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();

  router.events
    .pipe(
      tap((event) => {
        if (event instanceof NavigationStart || event instanceof NavigationSkipped) {
          const navigation = router.currentNavigation();
          const matchesPopstate =
            navigation?.trigger === 'popstate' &&
            visualTransitionUrl !== undefined &&
            visualTransitionUrl === router.serializeUrl(navigation.initialUrl);

          visualTransitionId = matchesPopstate && event instanceof NavigationStart ? event.id : undefined;

          if (matchesPopstate) visualTransitionUrl = undefined;

          if (visualTransitionUrl === undefined && visualTransitionId === undefined) revealOverlay();
        } else if (
          (event instanceof NavigationCancel || event instanceof NavigationError || event instanceof NavigationEnd) &&
          visualTransitionUrl === undefined &&
          event.id === visualTransitionId &&
          (!(event instanceof NavigationEnd) || router.parseUrl(event.urlAfterRedirects).queryParamMap.get(queryParam))
        ) {
          revealOverlay();
        }
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();

  // Overlay teardown can remove the host after destroying this injector.
  destroyRef.onDestroy(() => queueMicrotask(revealOverlay));

  return {
    browserPlayedTransition: () =>
      visualTransitionId !== undefined && router.lastSuccessfulNavigation()?.id === visualTransitionId,
    revealOverlay,
  };
};
