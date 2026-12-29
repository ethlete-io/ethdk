import { isPlatformBrowser, Location } from '@angular/common';
import { Injector, PLATFORM_ID, Signal, computed, inject, runInInjectionContext } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  Data,
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  NavigationStart,
  Params,
  Router,
} from '@angular/router';
import { filter, map, Observable } from 'rxjs';
import { equal } from '../utils/comparison';
import { memoizeSignal, previousSignalValue } from './signal-data-utils';

export type RouterState = {
  data: Data;
  pathParams: Params;
  queryParams: Params;
  title: string | null;
  fragment: string | null;
  /** The id of the current navigation, or of the last one that started. `null` before the first navigation. */
  id: number | null;
  /** What triggered that navigation. `null` before the first navigation. */
  trigger: RouterNavigationTrigger | null;
};

export type RouterNavigationTrigger = 'imperative' | 'popstate' | 'hashchange';

export const ET_PROPERTY_REMOVED = /* @__PURE__ */ Symbol('ET_PROPERTY_REMOVED');

export type InjectUtilConfig = {
  /** The injector to use for the injection. Must be provided if the function is not called from within a injection context. */
  injector?: Injector;
};

export type InjectUtilTransformConfig<In, Out> = {
  /**
   * A transform function similar to the `transform` function in Angular input bindings.
   * Can be used to transform the value before it is returned.
   * E.g. transforming `"true"` to `true` for a boolean attribute.
   */
  transform?: (value: In) => Out;
};

export const transformOrReturn = <In, Out>(src: Signal<In>, config?: InjectUtilTransformConfig<In, Out>) => {
  const transformer = config?.transform;

  if (transformer) {
    return computed(() => transformer(src()));
  }

  return src as unknown as Signal<Out>;
};

const createInitialRoute = () => {
  const isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  const router = inject(Router);

  if (!isBrowser) {
    return router.url;
  }

  return readLocationPath(inject(Location));
};

const readLocationPath = (location: Location) => {
  const path = location.path(true);

  return path.startsWith('/') ? path : `/${path}`;
};

/**
 * Inject the current router event.
 * A signal keeps only the latest event, so an effect misses events that come between two of its runs. Subscribe to
 * `router.events` when you need every event, e.g. every `NavigationError`.
 */
export const injectRouterEvent = /* @__PURE__ */ memoizeSignal(() => {
  const router = inject(Router);

  const initialRoute = createInitialRoute();

  return toSignal(router.events, {
    initialValue: new NavigationEnd(-1, initialRoute, initialRoute),
  });
});

type RouterWithTransitions = { navigationTransitions?: { events?: Observable<unknown> } };

/**
 * Workaround: Angular has no public event between the commit of a route and the creation of its components. Without
 * the private one, a value read shortly before the commit stays cached while those components are constructed.
 */
const injectInternalRouterEvent = /* @__PURE__ */ memoizeSignal(() => {
  const router = inject(Router);

  return toSignal((router as unknown as RouterWithTransitions).navigationTransitions?.events ?? router.events);
});

/**
 * Signal that indicates whether the router has been initialized.
 * It turns true once the first navigation has ended (completed, was cancelled, failed or was skipped), so a
 * component created while the first navigation runs still sees `false`. Injected after that point, it is `true`
 * right away.
 */
export const injectIsRouterInitialized = /* @__PURE__ */ memoizeSignal(() => {
  const router = inject(Router);
  const firstNavigationRunning = router.currentNavigation()?.id === 1;

  return toSignal(
    router.events.pipe(
      filter(
        (e) =>
          e instanceof NavigationEnd ||
          e instanceof NavigationCancel ||
          e instanceof NavigationError ||
          e instanceof NavigationSkipped,
      ),
      map(() => true),
    ),
    { initialValue: router.navigated && !firstNavigationRunning },
  ) as Signal<boolean>;
});

/**
 * Inject the current url.
 * The url includes query params as well as the fragment. Use `injectRoute` instead if you are not intrusted in those.
 * @example "/my-page?query=1&param=true#fragment"
 */
export const injectUrl = /* @__PURE__ */ memoizeSignal(() => {
  const event = injectRouterEvent();
  const internalEvent = injectInternalRouterEvent();
  const router = inject(Router);

  // Captured once for reads that happen before the router has committed any
  // navigation (SSR / initial load), where `router.url` isn't reliable yet.
  const initialRoute = createInitialRoute();

  return computed(() => {
    // We depend on `event`, `internalEvent` and `currentNavigation` only to get
    // re-evaluated around each navigation, but we read the *committed* url straight
    // from the router. The router commits `currentUrlTree` before it activates components,
    // so `router.url` is already correct inside a child component's constructor -
    // unlike the NavigationEnd event, which only reaches this signal *after*
    // activation.
    event();
    internalEvent();
    const currentNavigation = router.currentNavigation();

    // Before the very first navigation the router url isn't populated yet (e.g.
    // SSR / a deep link read before the initial navigation runs), so fall back
    // to the browser location captured at startup. `navigated` flips only at
    // NavigationEnd, so we also check for an in-flight navigation to stay correct
    // during the initial navigation's component construction.
    if (router.navigated || currentNavigation !== null) {
      return router.url;
    }

    return initialRoute;
  });
});

/**
 * Inject the current route
 * @example "/my-page"
 */
export const injectRoute = /* @__PURE__ */ memoizeSignal(() => {
  const url = injectUrl();

  return computed(() => {
    const fullUrl = url();
    const urlWithoutQueryParams = fullUrl.split('?')[0] ?? '';
    const withoutFragment = urlWithoutQueryParams.split('#')[0] ?? '';

    return withoutFragment;
  });
});

const withInjector = <R>(config: InjectUtilConfig | undefined, fn: () => R): R =>
  config?.injector ? runInInjectionContext(config.injector, fn) : fn();

export const createRouterState = (router: Router): RouterState => {
  let route = router.routerState.snapshot.root;

  while (route.firstChild) {
    route = route.firstChild;
  }

  const { data, params, queryParams, title, fragment } = route;
  const navigation = router.currentNavigation();

  return {
    data,
    pathParams: params,
    queryParams,
    title: title ?? null,
    fragment,
    id: navigation?.id ?? null,
    trigger: navigation?.trigger ?? null,
  };
};

/**
 * Read the current route (the committed url without query params and fragment) straight from the router.
 * Unlike the `injectRoute` signal this reads synchronously, so it can be used inside a `router.events` handler
 * where `router.url` is already committed. Before the first navigation commits it falls back to `location`
 * (without the base href) when given, else to the browser location.
 */
export const createRoute = (router: Router, location?: Location) => {
  const url = router.navigated ? router.url : readUncommittedUrl(router, location);

  return url.split('?')[0]?.split('#')[0] ?? '';
};

const readUncommittedUrl = (router: Router, location: Location | undefined) => {
  if (location) {
    return readLocationPath(location);
  }

  return typeof window === 'undefined'
    ? router.url
    : window.location.pathname + window.location.search + window.location.hash;
};

/**
 * Inject the complete router state. This includes the current route data, path params, query params, title and fragment,
 * plus the `id` and `trigger` of the current navigation (the last one once it has ended).
 */
export const injectRouterState = /* @__PURE__ */ memoizeSignal(() => {
  const event = injectRouterEvent();
  const internalEvent = injectInternalRouterEvent();
  const router = inject(Router);
  const lastStart = toSignal(
    router.events.pipe(
      filter((e): e is NavigationStart => e instanceof NavigationStart),
      map((e) => ({ id: e.id, trigger: e.navigationTrigger ?? null })),
    ),
    { initialValue: null },
  );

  return computed<RouterState>(
    () => {
      event();
      internalEvent();

      const state = createRouterState(router);

      if (state.id !== null) return state;

      const start = lastStart();

      return { ...state, id: start?.id ?? null, trigger: start?.trigger ?? null };
    },
    { equal },
  );
});

/** Inject a signal containing the current route fragment (the part after the # inside the url if present) */
export const injectFragment = <T = string | null>(
  config?: InjectUtilConfig & InjectUtilTransformConfig<string | null, T>,
) => {
  const routerState = withInjector(config, injectRouterState);
  const fragment = computed(() => routerState().fragment);

  return transformOrReturn(fragment, config);
};

/** Inject all currently available query parameters as a signal */
export const injectQueryParams = (config?: InjectUtilConfig) => {
  const routerState = withInjector(config, injectRouterState);

  const queryParams = computed(() => routerState().queryParams);

  return queryParams;
};

/** Inject all currently available route data as a signal */
export const injectRouteData = (config?: InjectUtilConfig) => {
  const routerState = withInjector(config, injectRouterState);

  const data = computed(() => routerState().data);

  return data;
};

/** Inject the current route title as a signal */
export const injectRouteTitle = <T = string | null>(
  config?: InjectUtilConfig & InjectUtilTransformConfig<string | null, T>,
) => {
  const routerState = withInjector(config, injectRouterState);
  const title = computed(() => routerState().title);

  return transformOrReturn(title, config);
};

/** Inject all currently available path parameters as a signal */
export const injectPathParams = (config?: InjectUtilConfig) => {
  const routerState = withInjector(config, injectRouterState);

  const pathParams = computed(() => routerState().pathParams);

  return pathParams;
};

export type InjectQueryParamConfig<T> = InjectUtilConfig &
  InjectUtilTransformConfig<string | null, T> & {
    /**
     * If true, the initial value will be read from the browser's url.
     * Note that this will not work with arrays or complex objects.
     */
    requireSync?: boolean;
  };

export type InjectQueryParamAllConfig<T> = InjectUtilConfig &
  InjectUtilTransformConfig<string[], T> & {
    /** If true, the values are read from the browser's url while the router has none. */
    requireSync?: boolean;
  };

const getQueryParamFromUrl = (key: string): string | null => {
  if (typeof window === 'undefined') return null;

  const urlParams = new URLSearchParams(window.location.search);
  return urlParams.get(key);
};

const getAllQueryParamsFromUrl = (key: string): string[] => {
  if (typeof window === 'undefined') return [];

  return new URLSearchParams(window.location.search).getAll(key);
};

const toValues = (value: string | string[] | undefined | null): string[] => {
  if (value === undefined || value === null) return [];

  return Array.isArray(value) ? value : [value];
};

/**
 * Inject a specific query parameter as a signal. A repeated parameter (`?tag=a&tag=b`) resolves to its first value;
 * use `injectQueryParamAll` to read every value.
 */
export const injectQueryParam = <T = string | null>(key: string, config?: InjectQueryParamConfig<T>) => {
  const queryParams = injectQueryParams(config);
  const src = computed(() => {
    const first = toValues(queryParams()[key])[0];

    return first ?? (config?.requireSync ? getQueryParamFromUrl(key) : null);
  });

  return transformOrReturn(src, config);
};

/** Inject every value of a specific query parameter as a signal. Resolves to an empty array when it is absent. */
export const injectQueryParamAll = <T = string[]>(key: string, config?: InjectQueryParamAllConfig<T>) => {
  const queryParams = injectQueryParams(config);
  const src = computed(() => {
    const values = toValues(queryParams()[key]);

    return values.length || !config?.requireSync ? values : getAllQueryParamsFromUrl(key);
  });

  return transformOrReturn(src, config);
};

/** Inject a specific route data item as a signal */
export const injectRouteDataItem = <T = unknown>(
  key: string,
  config?: InjectUtilConfig & InjectUtilTransformConfig<unknown, T>,
) => {
  const data = injectRouteData(config);
  const src = computed(() => data()[key] ?? null) as Signal<T>;

  return transformOrReturn(src, config);
};

/** Inject a specific path parameter as a signal */
export const injectPathParam = <T = string | null>(
  key: string,
  config?: InjectUtilConfig & InjectUtilTransformConfig<string | null, T>,
) => {
  const pathParams = injectPathParams(config);
  const src = computed(() => pathParams()[key] ?? null) as Signal<string | null>;

  return transformOrReturn(src, config);
};

/**
 * Inject query params that changed during navigation. Unchanged query params will be ignored.
 * Removed query params will be represented by the symbol `ET_PROPERTY_REMOVED`.
 */
export const injectQueryParamChanges = /* @__PURE__ */ memoizeSignal(() => {
  const queryParams = injectQueryParams();
  const prevQueryParams = previousSignalValue(queryParams);

  return computed(() => {
    const current = queryParams();
    const previous = prevQueryParams() ?? {};

    const changes: Record<string, unknown> = {};

    const allKeys = new Set<keyof typeof previous & keyof typeof current>([
      ...Object.keys(previous),
      ...Object.keys(current),
    ]);

    for (const key of allKeys) {
      if (!equal(previous[key], current[key])) {
        const val = current[key] === undefined ? ET_PROPERTY_REMOVED : current[key];

        changes[key] = val;
      }
    }

    return changes;
  });
});

/**
 * Inject path params that changed during navigation. Unchanged path params will be ignored.
 * Removed path params will be represented by the symbol `ET_PROPERTY_REMOVED`.
 */
export const injectPathParamChanges = /* @__PURE__ */ memoizeSignal(() => {
  const pathParams = injectPathParams();
  const prevPathParams = previousSignalValue(pathParams);

  return computed(() => {
    const current = pathParams();
    const previous = prevPathParams() ?? {};

    const changes: Record<string, unknown> = {};

    const allKeys = new Set<keyof typeof previous & keyof typeof current>([
      ...Object.keys(previous),
      ...Object.keys(current),
    ]);

    for (const key of allKeys) {
      if (!equal(previous[key], current[key])) {
        const val = current[key] === undefined ? ET_PROPERTY_REMOVED : current[key];

        changes[key] = val;
      }
    }

    return changes;
  });
});

/**
 * The state handed to the navigation that is currently in progress, i.e. what
 * `router.navigate(…, { state })` passed - typed to whatever you expect.
 *
 * Read **synchronously**, in a constructor or a resolver, and deliberately not a signal: navigation state exists
 * only for the duration of the navigation that carries it. By the time an effect flushed, the navigation would be
 * over and the answer always `null`. Returns `null` when there is no navigation in flight or it carried no state -
 * which is the normal case for a page arrived at by typing its URL, so always handle it.
 *
 * Use it for the things a URL should not carry: a "you were redirected because…" reason, a pre-fetched object the
 * previous page already had, a scroll intent. Anything the page needs to survive a reload belongs in the URL.
 *
 * @example
 * type CheckoutNavState = { fromCart: boolean };
 *
 * export class CheckoutComponent {
 *   private navState = injectRouterNavigationState<CheckoutNavState>();
 *
 *   protected cameFromCart = this.navState?.fromCart ?? false;
 * }
 */
export const injectRouterNavigationState = <T>(config?: InjectUtilConfig): T | null => {
  const router = withInjector(config, () => inject(Router));

  return (router.currentNavigation()?.extras.state as T | undefined) ?? null;
};
