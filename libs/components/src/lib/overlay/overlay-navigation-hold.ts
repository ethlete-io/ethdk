import { DOCUMENT, Location } from '@angular/common';
import { DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ActivatedRouteSnapshot,
  GuardsCheckEnd,
  GuardsCheckStart,
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  Route,
  Router,
  ROUTER_CONFIGURATION,
} from '@angular/router';
import { filter, fromEventPattern, Subscription, tap } from 'rxjs';

type HeldNavigation = { id: number; answer: Promise<boolean>; stayed: boolean };

const routeConfigsOf = (route: ActivatedRouteSnapshot): Route[] => [
  ...(route.routeConfig ? [route.routeConfig] : []),
  ...route.children.flatMap(routeConfigsOf),
];

/** Lets a navigation wait for an answer that arrives after its `NavigationStart`. */
export const createOverlayNavigationHold = (router: Router) => {
  const location = inject(Location);
  const document = inject(DOCUMENT);
  const routerConfiguration = inject(ROUTER_CONFIGURATION, { optional: true });
  const angularRestoresHistory = routerConfiguration?.canceledNavigationResolution === 'computed';

  const historyIndex = () => document.defaultView?.navigation?.currentEntry?.index ?? null;

  let settledIndex = historyIndex();
  let browserTarget: { path: string; state: unknown } | null = null;
  let pendingAnswer: Promise<boolean> | null = null;
  let held: HeldNavigation | null = null;
  let removeGuards: (() => void) | null = null;

  const addGuards = (navigation: HeldNavigation, target: ActivatedRouteSnapshot) => {
    const guard = () => navigation.answer;
    const configs = new Set([...routeConfigsOf(router.routerState.snapshot.root), ...routeConfigsOf(target)]);
    const originals = [...configs].map(({ canActivate, canDeactivate }) => ({ canActivate, canDeactivate }));

    for (const config of configs) {
      config.canActivate = [guard, ...(config.canActivate ?? [])];
      config.canDeactivate = [guard, ...(config.canDeactivate ?? [])];
    }

    removeGuards = () => {
      [...configs].forEach((config, index) => Object.assign(config, originals[index]));
      removeGuards = null;
    };
  };

  const settle = () => {
    browserTarget = null;
    settledIndex = historyIndex();
  };

  const returnToHeldEntry = () => {
    if (!browserTarget || angularRestoresHistory) return;

    const index = historyIndex();
    // Browsers without the Navigation API do not tell the direction, so a back step is assumed.
    const delta = index === null || settledIndex === null ? 1 : settledIndex - index;

    // Angular wrote the current URL over the entry the browser moved to.
    location.replaceState(browserTarget.path, '', browserTarget.state);
    browserTarget = null;

    if (delta !== 0) location.historyGo(delta);
  };

  const onCancel = (event: NavigationCancel) => {
    if (
      event.code === NavigationCancellationCode.Redirect ||
      event.code === NavigationCancellationCode.SupersededByNewNavigation
    ) {
      return;
    }

    if (held?.id === event.id && held.stayed) returnToHeldEntry();
    else settle();
  };

  fromEventPattern<{ type?: string }>(
    (listener) => location.subscribe(listener),
    (_, subscription?: Subscription) => subscription?.unsubscribe(),
  )
    .pipe(
      filter((event) => event.type === 'popstate'),
      tap(() => (browserTarget = { path: location.path(true), state: location.getState() })),
      takeUntilDestroyed(),
    )
    .subscribe();

  router.events
    .pipe(
      tap((event) => {
        if (event instanceof GuardsCheckStart) {
          if (held?.id === event.id) addGuards(held, event.state.root);

          return;
        }

        if (event instanceof GuardsCheckEnd) removeGuards?.();

        if (event instanceof NavigationCancel) {
          removeGuards?.();
          onCancel(event);
        } else if (
          event instanceof NavigationEnd ||
          event instanceof NavigationSkipped ||
          event instanceof NavigationError
        ) {
          removeGuards?.();
          settle();
        }
      }),
      takeUntilDestroyed(),
    )
    .subscribe();

  inject(DestroyRef).onDestroy(() => removeGuards?.());

  return {
    isAsking: () => pendingAnswer !== null,

    /** Holds the navigation until `ask` answers. While a question is open, a further navigation shares its answer. */
    hold: (navigationId: number, ask: () => Promise<boolean>) => {
      pendingAnswer ??= ask().finally(() => (pendingAnswer = null));

      const navigation: HeldNavigation = { id: navigationId, answer: pendingAnswer, stayed: false };

      navigation.answer = pendingAnswer.then((mayLeave) => {
        navigation.stayed = !mayLeave;

        return mayLeave;
      });
      held = navigation;
    },
  };
};
