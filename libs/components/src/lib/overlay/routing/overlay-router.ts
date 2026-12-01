import { Location, PopStateEvent } from '@angular/common';
import {
  DestroyRef,
  InjectionToken,
  Injector,
  StaticProvider,
  Signal,
  Type,
  WritableSignal,
  afterNextRender,
  computed,
  effect,
  inject,
  isSignal,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  NavigationStart,
  Router,
} from '@angular/router';
import {
  createComponentId,
  defineProvider,
  fromNextFrame,
  injectQueryParam,
  injectRoute,
  nextFrame,
  toInjectFn,
  toProvideFn,
  toToken,
} from '@ethlete/core';
import { Subscription, asapScheduler, filter, fromEventPattern, map, observeOn, switchMap, take, tap } from 'rxjs';
import { OVERLAY_REF } from '../overlay-ref';
import { getOverlayRefInternals } from '../overlay-ref-internal';

export const OVERLAY_ROUTER_CONFIG_TOKEN = new InjectionToken<OverlayRouterConfig>('OVERLAY_ROUTER_CONFIG_TOKEN');

export type OverlayRoute = {
  /** The component to render. */
  component: Type<unknown>;

  /**
   * The route of the page.
   *
   * @example
   * "/" // The root route
   * "/two" // The route "two"
   */
  path: `/${string}`;

  /** The inputs to pass to the component. Signal values are unwrapped. */
  inputs?: Record<string, unknown>;

  /**
   * Overrides the animation direction used when navigating to or away from this route.
   * Useful for routes that conceptually sit "before" the others, like a sidebar page that
   * should slide in from the left. An explicit direction passed to `navigate()` always wins.
   */
  navigationDirection?: {
    /** Direction to play when this route becomes active. */
    to?: OverlayRouterNavigationDirection;

    /** Direction to play when navigating away from this route. */
    from?: OverlayRouterNavigationDirection;
  };
};

export type OverlayRouterConfig = {
  /** The routes to be able to navigate to. */
  routes: OverlayRoute[];

  /**
   * The route on which to start.
   * @default routes[0].path // The first route, or "/" if none is defined
   */
  initialRoute?: string;

  /**
   * Mirror the active overlay route into the browser URL as a query param, for browser back/forward
   * integration. The param key is per instance, so a URL cannot restore a route (no deep links).
   * Requires the Angular `Router` to be available.
   *
   * @default false
   */
  syncUrl?: boolean;
};

export type OverlayRouterNavigationDirection = 'forward' | 'backward';

export type OverlayRouterNavigateConfig = {
  navigationDirection?: OverlayRouterNavigationDirection;
};

export type OverlayRouterNavigationGuardContext = {
  from: string;

  /** The resolved route being navigated to. */
  to: string;
};

export type OverlayRouterNavigationGuard = (context: OverlayRouterNavigationGuardContext) => boolean | Promise<boolean>;

export type OverlayRouterTransitionType = 'slide' | 'fade' | 'overlay' | 'vertical' | 'none';

export type OverlayRouterResolvedPath = {
  route: string;
  type: 'back' | 'replace-current' | 'absolute' | 'forward';
};

export type OverlayRouter = {
  /** The current route, but delayed by one frame to ensure that the needed animation classes are applied. */
  currentRoute: Signal<string>;

  /** Routes registered at runtime in addition to the configured ones. */
  extraRoutes: WritableSignal<OverlayRoute[]>;

  /** The transition to play when navigating between routes. */
  transitionType: WritableSignal<OverlayRouterTransitionType>;

  /** @internal */
  skipRouteTransition: Signal<boolean>;

  /** The direction of the current navigation. */
  navigationDirection: WritableSignal<OverlayRouterNavigationDirection>;

  /** Whether an in-memory history entry exists to go back to. */
  canGoBack: Signal<boolean>;

  /**
   * Whether a navigation is in flight - waiting on a navigation guard, or committed but not yet
   * observable on `currentRoute`.
   */
  navigationPending: Signal<boolean>;

  /** All navigable routes (configured + extra) with signal inputs unwrapped. */
  routes: Signal<OverlayRoute[]>;

  /** The route currently being displayed. */
  currentPage: Signal<OverlayRoute | null>;

  navigate: (route: string | (string | number)[], config?: OverlayRouterNavigateConfig) => void;

  /**
   * Registers a check run before every route change, including the ones the browser's back and
   * forward buttons trigger. Resolving `false` cancels the navigation. Returns a function that
   * unregisters the check again.
   *
   * @example
   * inject(DestroyRef).onDestroy(router.registerNavigationGuard(() => confirmDiscard()));
   */
  registerNavigationGuard: (guard: OverlayRouterNavigationGuard) => () => void;

  back: () => boolean;

  resolvePath: (route: string | (string | number)[]) => OverlayRouterResolvedPath;

  addRoute: (route: OverlayRoute) => void;

  removeRoute: (path: string) => void;

  /** @internal Returns `true` when the route actually changed. */
  updateCurrentRoute: (route: string) => boolean;

  /** @internal */
  navigateToInitialRoute: () => void;
};

const watchBrowserVisualTransition = (router: Router, location: Location | null) => {
  const destroyRef = inject(DestroyRef);
  let visualTransitionUrl: string | undefined;
  let visualTransitionId: number | undefined;

  fromEventPattern<PopStateEvent>(
    (listener) => location?.subscribe(listener),
    (_, subscription?: Subscription) => subscription?.unsubscribe(),
  )
    .pipe(
      filter((event) => event.type === 'popstate'),
      tap((event) => {
        visualTransitionUrl =
          event.hasUAVisualTransition === true && event.url !== undefined
            ? router.serializeUrl(router.parseUrl(event.url))
            : undefined;
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();

  router.events
    .pipe(
      filter((event) => event instanceof NavigationStart || event instanceof NavigationSkipped),
      tap((event) => {
        const navigation = router.currentNavigation();
        visualTransitionId =
          event instanceof NavigationStart &&
          navigation?.trigger === 'popstate' &&
          visualTransitionUrl !== undefined &&
          visualTransitionUrl === router.serializeUrl(navigation.initialUrl)
            ? event.id
            : undefined;
        visualTransitionUrl = undefined;
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();

  return () => visualTransitionId !== undefined && router.lastSuccessfulNavigation()?.id === visualTransitionId;
};

const OVERLAY_ROUTER_DEF = /* @__PURE__ */ defineProvider(
  (): OverlayRouter => {
    const overlayRef = inject(OVERLAY_REF);
    const config = inject(OVERLAY_ROUTER_CONFIG_TOKEN);
    const location = inject(Location, { optional: true });
    const injector = inject(Injector);
    const destroyRef = inject(DestroyRef);
    const id = createComponentId('ovr');
    let syncUrl = config.syncUrl ?? false;
    let ownHistoryEntries = 0;
    let closingNavigation: 'pending' | 'navigated' | 'stayed' | null = null;
    let urlAtClose: string | null = null;
    let destroyed = false;
    let ownNavigationsInFlight = 0;
    let clearWhenOwnNavigationsSettle = false;

    let router: Router | null = null;
    let route: Signal<string> | null = null;

    const getInitialRoute = () => config.initialRoute ?? config.routes[0]?.path ?? '/';

    const syncCurrentRoute = signal(getInitialRoute());

    /** In-memory navigation history, used to power `back()`/`canGoBack()` independently of the browser. */
    const history = signal<string[]>([]);
    const nativeBrowserBackStack = signal<string[]>([]);
    const pendingNavigations = signal(0);

    // The current route, but delayed by one frame to ensure that the needed animation classes are applied.
    const currentRoute = toSignal(
      toObservable(syncCurrentRoute).pipe(switchMap((r) => fromNextFrame().pipe(map(() => r)))),
      { initialValue: getInitialRoute() },
    );

    const navigationPending = computed(() => pendingNavigations() > 0 || currentRoute() !== syncCurrentRoute());

    const extraRoutes = signal<OverlayRoute[]>([]);

    const transitionType = signal<OverlayRouterTransitionType>('slide');

    const skipRouteTransition = signal(false);
    let cancelTransitionReset: (() => void) | undefined;

    destroyRef.onDestroy(() => cancelTransitionReset?.());

    const navigationDirection = signal<OverlayRouterNavigationDirection>('forward');

    const canGoBack = computed(() => history().length > 0);

    const routes = computed(() => {
      const allRoutes = [...config.routes, ...extraRoutes()];

      return allRoutes.map((r) => ({
        ...r,
        inputs: Object.entries(r.inputs ?? {}).reduce(
          (acc, [key, value]) => {
            acc[key] = isSignal(value) ? value() : value;

            return acc;
          },
          {} as Record<string, unknown>,
        ),
      }));
    });

    const currentPage = computed(() => {
      const curr = syncCurrentRoute();

      return routes().find((r) => r.path === curr) ?? null;
    });

    const readUrlParam = () => {
      if (!router) return undefined;

      const value: unknown = router.parseUrl(router.url).queryParams[id];

      return typeof value === 'string' ? value : undefined;
    };

    const updateBrowserUrl = (r: string | undefined, replaceUrl = false) => {
      if (!router || !route) return;

      const addsHistoryEntry = !replaceUrl && r !== readUrlParam();

      if (addsHistoryEntry) {
        ownHistoryEntries++;
      }

      ownNavigationsInFlight++;

      const settled = (committed: boolean) => {
        ownNavigationsInFlight--;

        if (!committed && addsHistoryEntry) {
          ownHistoryEntries = Math.max(0, ownHistoryEntries - 1);
        }

        if (ownNavigationsInFlight === 0 && clearWhenOwnNavigationsSettle) {
          clearWhenOwnNavigationsSettle = false;
          clearUrlParam();
        }
      };

      router
        .navigate([route()], {
          queryParams: { [id]: r },
          queryParamsHandling: 'merge',
          replaceUrl,
        })
        .then(settled, () => settled(false));
    };

    const updateCurrentRoute = (r: string, skipTransition = false) => {
      if (r === syncCurrentRoute()) return false;

      if (routes().findIndex((rt) => rt.path === r) === -1) {
        if (ngDevMode) {
          console.error(`[OverlayRouter] The route "${r}" does not exist.`, config);
        }

        return false;
      }

      cancelTransitionReset?.();
      skipRouteTransition.set(skipTransition);

      if (skipTransition) {
        const render = afterNextRender(
          () => {
            // The outlet applies its animation end classes two frames after rendering the new page.
            cancelTransitionReset = nextFrame(() => {
              cancelTransitionReset = nextFrame(() => skipRouteTransition.set(false));
            });
          },
          { injector },
        );
        cancelTransitionReset = () => render.destroy();
      }

      syncCurrentRoute.set(r);
      updateBrowserUrl(r);

      return true;
    };

    const resolvePath = (r: string | (string | number)[]): OverlayRouterResolvedPath => {
      if (Array.isArray(r)) {
        r = r.join('/');
      }

      if (r === '') {
        r = '/';
      }

      const isAbsolute = r.startsWith('/');
      const isReplaceCurrent = r.startsWith('./');
      const isBack = r.startsWith('../');
      const isForward = !isAbsolute && !isReplaceCurrent && !isBack;

      const curr = syncCurrentRoute();

      if (isForward) {
        r = `${curr.replace(/\/+$/, '')}/${r}`;
      } else if (isReplaceCurrent) {
        const currSegments = curr.split('/').filter((s) => s !== '');
        currSegments.pop();

        const newSegments = r.split('/').filter((s) => s !== '.');

        r = `/${currSegments.concat(newSegments).join('/')}`;
      } else if (isBack) {
        const currSegments = curr.split('/').filter((s) => s !== '');
        const newSegments = r.split('/').filter((s) => s !== '..');
        const stepsBack = r.split('/').filter((s) => s === '..').length;

        for (let i = 0; i < stepsBack; i++) {
          currSegments.pop();
        }

        r = `/${currSegments.concat(newSegments).join('/')}`;
      }

      return {
        route: r,
        type: isBack || r === '/' ? 'back' : isReplaceCurrent ? 'replace-current' : isAbsolute ? 'absolute' : 'forward',
      };
    };

    const navigationGuards = new Set<OverlayRouterNavigationGuard>();

    const registerNavigationGuard = (guard: OverlayRouterNavigationGuard) => {
      navigationGuards.add(guard);

      return () => {
        navigationGuards.delete(guard);
      };
    };

    /**
     * Answers synchronously for as long as the guards do, and only goes async from the first one that
     * returns a promise: a route change deferred by a microtask lands after the frame the outlet
     * measured for its transition.
     */
    const canLeave = (from: string, to: string): boolean | Promise<boolean> => {
      const guards = [...navigationGuards];

      const runFrom = (index: number): boolean | Promise<boolean> => {
        for (let i = index; i < guards.length; i++) {
          const mayLeave = guards[i]?.({ from, to }) ?? true;

          if (mayLeave === false) {
            return false;
          }

          if (mayLeave !== true) {
            return mayLeave.then((allowed) => (allowed ? runFrom(i + 1) : false));
          }
        }

        return true;
      };

      return runFrom(0);
    };

    const whenAllowed = (attempt: { from: string; to: string; allowed: () => void; blocked?: () => void }) => {
      const result = canLeave(attempt.from, attempt.to);

      if (result === true) {
        attempt.allowed();

        return;
      }

      pendingNavigations.update((count) => count + 1);

      void Promise.resolve(result).then((mayLeave) => {
        pendingNavigations.update((count) => count - 1);

        return mayLeave ? attempt.allowed() : attempt.blocked?.();
      });
    };

    const commitNavigation = (commit: {
      resolvedRoute: OverlayRouterResolvedPath;
      from: string;
      navigateConfig?: OverlayRouterNavigateConfig;
      skipTransition?: boolean;
    }) => {
      const { resolvedRoute, from, navigateConfig, skipTransition } = commit;

      const allRoutes = routes();
      const targetDirectionHint = allRoutes.find((rt) => rt.path === resolvedRoute.route)?.navigationDirection?.to;
      const sourceDirectionHint = allRoutes.find((rt) => rt.path === from)?.navigationDirection?.from;

      const defaultDirection = resolvedRoute.type === 'back' ? 'backward' : 'forward';

      const fromIndex = allRoutes.findIndex((rt) => rt.path === from);
      const targetIndex = allRoutes.findIndex((rt) => rt.path === resolvedRoute.route);
      const routeOrderDirection =
        fromIndex === -1 || targetIndex === -1 ? defaultDirection : targetIndex < fromIndex ? 'backward' : 'forward';

      // Route hints and route order only affect the played animation. The history bookkeeping below
      // must stay tied to the actual navigation semantics, or `back()` would misbehave for them.
      const historyDirection = navigateConfig?.navigationDirection ?? defaultDirection;
      const animationDirection =
        navigateConfig?.navigationDirection ?? targetDirectionHint ?? sourceDirectionHint ?? routeOrderDirection;

      navigationDirection.set(animationDirection);

      if (updateCurrentRoute(resolvedRoute.route, skipTransition)) {
        history.update((h) => (historyDirection === 'backward' ? h.slice(0, -1) : [...h, from]));
      }
    };

    const navigate = (r: string | (string | number)[], navigateConfig?: OverlayRouterNavigateConfig) => {
      const resolvedRoute = resolvePath(r);
      const from = syncCurrentRoute();

      if (resolvedRoute.route === from) {
        return;
      }

      whenAllowed({
        from,
        to: resolvedRoute.route,
        allowed: () => commitNavigation({ resolvedRoute, from, navigateConfig }),
      });
    };

    const back = () => {
      if (syncUrl && location) {
        location.back();

        return true;
      }

      const target = history().at(-1);

      if (target === undefined) {
        return false;
      }

      navigate(target, { navigationDirection: 'backward' });

      return true;
    };

    const addRoute = (r: OverlayRoute) => {
      extraRoutes.set([...extraRoutes(), r]);
    };

    const removeRoute = (path: string) => {
      extraRoutes.set(extraRoutes().filter((r) => r.path !== path));
    };

    const navigateToInitialRoute = () => {
      updateCurrentRoute(getInitialRoute());
    };

    const setupUrlSync = () => {
      const angularRouter = inject(Router, { optional: true });

      if (!angularRouter) {
        if (ngDevMode) {
          console.warn(
            '[OverlayRouter] `syncUrl` is enabled but no Angular Router is available. URL sync is disabled.',
          );
        }

        syncUrl = false;

        return;
      }

      router = angularRouter;
      route = injectRoute();

      const currentRouteQueryParam = injectQueryParam(id);
      const browserPlayedTransition = watchBrowserVisualTransition(angularRouter, location);

      updateBrowserUrl(syncCurrentRoute());

      let isFirstRouteEvent = true;
      let isClosing = false;
      let isUndoingVetoedMove = false;

      overlayRef
        .beforeClosedEvent()
        .pipe(
          take(1),
          tap(({ source }) => {
            isClosing = true;

            // While its own navigation is in flight, the URL is about to change to an entry this overlay owns.
            if (ownNavigationsInFlight === 0) urlAtClose = angularRouter.url;

            if (source === 'navigation') {
              watchClosingNavigation(angularRouter);
            }
          }),
        )
        .subscribe();

      effect(() => {
        const r = currentRouteQueryParam();

        untracked(() => {
          if (isFirstRouteEvent) {
            isFirstRouteEvent = false;

            return;
          }

          const skipTransition = browserPlayedTransition();

          // The user navigated back or forward using the browser history
          if (!r) {
            ownHistoryEntries = 0;

            // The route query param no longer exists - close the overlay
            const internals = getOverlayRefInternals(overlayRef);

            if (skipTransition && internals) {
              internals.closeWithoutAnimation();
            } else {
              overlayRef.close();
            }

            if (!isClosing) {
              updateBrowserUrl(syncCurrentRoute());
            }
          } else if (r !== syncCurrentRoute()) {
            const navStack = nativeBrowserBackStack();
            const curr = syncCurrentRoute();

            // An empty nav stack means the only way to have got here is back.
            const isForward = navStack.length > 0 && r === navStack[navStack.length - 1];
            const nextStack = !navStack.length ? [curr] : isForward ? navStack.slice(0, -1) : [...navStack, curr];

            ownHistoryEntries = Math.max(0, ownHistoryEntries + (isForward ? 1 : -1));

            const resolvedRoute = resolvePath(r);

            whenAllowed({
              from: curr,
              to: resolvedRoute.route,
              allowed: () => {
                commitNavigation({
                  resolvedRoute,
                  from: curr,
                  navigateConfig: { navigationDirection: isForward ? 'forward' : 'backward' },
                  skipTransition,
                });
                nativeBrowserBackStack.set(nextStack);
              },
              // The browser already moved, so a veto has to step it back to the entry it left, or
              // the URL names a route that is not being rendered.
              blocked: () => {
                ownHistoryEntries = Math.max(0, ownHistoryEntries + (isForward ? -1 : 1));
                isUndoingVetoedMove = true;
                location?.historyGo(isForward ? -1 : 1);
              },
            });
          } else if (isUndoingVetoedMove) {
            isUndoingVetoedMove = false;
          } else {
            // The navigation was triggered by ui interaction. Clear the back nav stack.
            nativeBrowserBackStack.set([]);
          }
        });
      });
    };

    if (syncUrl) {
      setupUrlSync();
    }

    const clearUrlParam = () => {
      if (readUrlParam() === undefined) return;

      // Once another navigation moved the URL past this overlay's last entry, the entries above it are not ours to pop.
      const ownsTopEntry = urlAtClose === null || router?.url === urlAtClose;

      if (location && ownHistoryEntries > 0 && ownsTopEntry) {
        location.historyGo(-ownHistoryEntries);
      } else {
        updateBrowserUrl(undefined, true);
      }
    };

    const pathOf = (url: string) => url.split(/[?#]/, 1)[0];

    // Touching the history while the navigation that closed the overlay is in flight would cancel it.
    // Once it settles, only a navigation that stayed on this page (a guard cancelled it) leaves the param behind.
    const watchClosingNavigation = (angularRouter: Router) => {
      const pathAtClose = pathOf(angularRouter.url);

      urlAtClose = angularRouter.url;

      closingNavigation = 'pending';

      angularRouter.events
        .pipe(
          filter(
            (event) =>
              event instanceof NavigationEnd ||
              event instanceof NavigationCancel ||
              event instanceof NavigationError ||
              event instanceof NavigationSkipped,
          ),
          // The router emits the end event before it drops the finished navigation.
          observeOn(asapScheduler),
          filter(() => angularRouter.currentNavigation() === null),
          take(1),
          tap(() => {
            closingNavigation = pathOf(angularRouter.url) === pathAtClose ? 'stayed' : 'navigated';

            if (closingNavigation === 'navigated') {
              if (readUrlParam() !== undefined) updateBrowserUrl(undefined, true);
            } else if (destroyed) {
              clearUrlParam();
            }
          }),
        )
        .subscribe();
    };

    destroyRef.onDestroy(() => {
      destroyed = true;

      if (!syncUrl || closingNavigation === 'pending' || closingNavigation === 'navigated') return;

      // The param of a navigation still in flight is not in the URL yet, so clearing it now would miss it.
      if (ownNavigationsInFlight > 0) {
        clearWhenOwnNavigationsSettle = true;

        return;
      }

      clearUrlParam();
    });

    return {
      currentRoute,
      extraRoutes,
      transitionType,
      skipRouteTransition: skipRouteTransition.asReadonly(),
      navigationDirection,
      canGoBack,
      navigationPending,
      routes,
      currentPage,
      navigate,
      registerNavigationGuard,
      back,
      resolvePath,
      addRoute,
      removeRoute,
      updateCurrentRoute,
      navigateToInitialRoute,
    };
  },
  { name: 'OverlayRouter' },
);

export const provideOverlayRouterService = /* @__PURE__ */ toProvideFn(OVERLAY_ROUTER_DEF);
export const injectOverlayRouter = /* @__PURE__ */ toInjectFn(OVERLAY_ROUTER_DEF);
export const OVERLAY_ROUTER_TOKEN = /* @__PURE__ */ toToken(OVERLAY_ROUTER_DEF);

export const provideOverlayRouterConfig = (config: OverlayRouterConfig): StaticProvider[] => {
  return [
    {
      provide: OVERLAY_ROUTER_CONFIG_TOKEN,
      useValue: config,
    },
  ];
};

/**
 * Provides both the overlay router config and the overlay router itself, so a consumer only needs
 * a single entry in the overlay's `providers` instead of wiring the router separately.
 *
 * @example
 * overlayManager.open(MyOverlay, {
 *   strategies: dialogOverlayStrategy(),
 *   providers: [provideOverlayRouter({ routes: [...] })],
 * });
 */
export const provideOverlayRouter = (config: OverlayRouterConfig): StaticProvider[] => {
  return [...provideOverlayRouterConfig(config), ...provideOverlayRouterService()];
};
