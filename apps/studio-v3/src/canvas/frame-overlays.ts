import {
  ComponentRef,
  createEnvironmentInjector,
  DestroyRef,
  EnvironmentInjector,
  inject,
  InjectionToken,
  Injector,
  Provider,
} from '@angular/core';
import { OverlayManager, provideOverlayManager } from '@ethlete/components';
import {
  AngularRenderer,
  injectBreakpointObserver,
  injectRenderer,
  OverlayRuntime,
  OverlayRuntimePositionStrategy,
  OverlayRuntimeRef,
  provideBreakpointObserver,
  provideOverlayRuntime,
} from '@ethlete/core';
import { frameBoxOf } from '../app/sheet-trigger.directive';
import { placeFrameScreen } from './frame-screen';

type FramePage = Pick<ComponentRef<unknown>, 'injector' | 'location'>;
type BreakpointObserver = NonNullable<ReturnType<typeof injectBreakpointObserver>>;
type RootProvider<T> = { provide: InjectionToken<T>; useFactory: () => T };

const OVERLAY_MANAGER_PROVIDERS = provideOverlayManager() as [RootProvider<OverlayManager>];
const OVERLAY_RUNTIME_PROVIDERS = provideOverlayRuntime() as [RootProvider<OverlayRuntime>];
const BREAKPOINT_OBSERVER_PROVIDERS = provideBreakpointObserver() as [RootProvider<BreakpointObserver>];

const frameDocumentOf = (container: HTMLElement, box: HTMLElement) => {
  const document = container.ownerDocument;
  const heard = new WeakMap<EventListener, EventListener>();
  const isOwn = ({ type, target }: Event) =>
    type.startsWith('key') ? box.hasAttribute('data-screen') : target instanceof Node && box.contains(target);
  const ownListenerOf = (listener: EventListener) => {
    const ownListener = heard.get(listener) ?? ((event: Event) => isOwn(event) && listener(event));
    heard.set(listener, ownListener);

    return ownListener;
  };
  const listenVia =
    (method: 'addEventListener' | 'removeEventListener') =>
    (type: string, ...[listener, options]: [EventListener, boolean?]) =>
      document[method](type, ownListenerOf(listener), options);
  const own = {
    body: container,
    get activeElement() {
      return box.contains(document.activeElement) ? document.activeElement : container;
    },
    addEventListener: listenVia('addEventListener'),
    removeEventListener: listenVia('removeEventListener'),
  };

  return new Proxy(document, {
    get: (target, key) => {
      if (Object.hasOwn(own, key)) return Reflect.get(own, key);
      const value = Reflect.get(target, key, target);

      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
};

/** Where an overlay asks to stand, with no window that turns, moves or hides it. */
const atItsOwnPlace = <T extends OverlayRuntimePositionStrategy | undefined>(strategy: T): T =>
  strategy?.kind === 'anchored'
    ? {
        ...strategy,
        fallbackPlacements: [],
        minAvailableSpace: undefined,
        shift: false,
        autoResize: false,
        autoHide: false,
        autoCloseIfReferenceHidden: false,
      }
    : strategy;

type GrowsWithOpened = (origin: Element | null) => boolean;

const originOf = (strategy: OverlayRuntimePositionStrategy | undefined) =>
  strategy?.kind === 'anchored' && strategy.referenceElement instanceof Element ? strategy.referenceElement : null;

const isBeyondTheWindow = (origin: Element) => {
  const { left, top, right, bottom } = origin.getBoundingClientRect();
  const { clientWidth, clientHeight } = origin.ownerDocument.documentElement;

  return right <= 0 || bottom <= 0 || left >= clientWidth || top >= clientHeight;
};

/** Above none: the SDK still takes an origin that only touches the edge of the window for hidden. */
const ANY_SHARE = 1e-7;

/** Calls `arrived` each time the window begins to show some of `origin`, wherever the canvas moves it. */
const watchArrival = (origin: Element, arrived: () => void) => {
  // Invariant: a named root. Without one, or with the document, the observer of a page on the canvas leaves the window out.
  // eslint-disable-next-line ethlete/no-native-observers -- it lives as long as one wait of an overlay, not as a component
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some(({ intersectionRatio }) => intersectionRatio > 0)) arrived();
    },
    { root: origin.ownerDocument.documentElement, threshold: ANY_SHARE },
  );
  observer.observe(origin);

  return observer;
};

/** On the canvas the window is no screen of the page: an overlay whose origin it leaves out waits unseen, still open. */
const keepOpenBeyondTheWindow = (
  ref: OverlayRuntimeRef,
  { box, renderer }: { box: HTMLElement; renderer: AngularRenderer },
) => {
  const origin = originOf(ref.config.positionStrategy);
  if (!origin) return;

  let arrival: IntersectionObserver | null = null;
  const stopWaiting = () => {
    arrival?.disconnect();
    arrival = null;
  };
  // The SDK places every open overlay anew on a scroll of the window, but hears no move of the canvas.
  const placeAnew = () => {
    stopWaiting();
    origin.ownerDocument.defaultView?.dispatchEvent(new Event('scroll'));
  };
  ref.afterClosed().subscribe(stopWaiting);

  const close = ref.close;
  ref.close = (result, source) => {
    const isLeftOut =
      source === 'reference-detached' &&
      origin.isConnected &&
      !box.hasAttribute('data-screen') &&
      isBeyondTheWindow(origin);
    if (!isLeftOut) {
      close(result, source);

      return;
    }
    renderer.setStyle(ref.elements.paneElement, { visibility: 'hidden' });
    arrival ??= watchArrival(origin, placeAnew);
  };
};

const createFrameRuntime = (growsWithOpened: GrowsWithOpened): OverlayRuntime => {
  const runtime = OVERLAY_RUNTIME_PROVIDERS[0].useFactory();
  const renderer = injectRenderer();

  return {
    ...runtime,
    mount: ({ container, ...config }, onMount) => {
      const box = container && frameBoxOf(container);

      const placed = box ? { ...config, document: frameDocumentOf(container, box) } : { ...config, container };
      if (!growsWithOpened(originOf(config.positionStrategy))) {
        const ref = runtime.mount(placed, onMount);
        if (box) keepOpenBeyondTheWindow(ref as OverlayRuntimeRef, { box, renderer });

        return ref;
      }

      const ref = runtime.mount({ ...placed, positionStrategy: atItsOwnPlace(config.positionStrategy) }, onMount);
      const place = ref.updatePositionStrategy;
      ref.updatePositionStrategy = (strategy) => place(atItsOwnPlace(strategy));

      return ref;
    },
  };
};

/** `growsWithOpened`: the frame makes room for what opens at `origin`, so the window sets an overlay no limit. */
export const createFrameOverlays = (host: Element, { growsWithOpened }: { growsWithOpened: GrowsWithOpened }) => {
  const studioBreakpoints = injectBreakpointObserver();
  let opening: BreakpointObserver | null = null;
  const breakpointsOfOpening: BreakpointObserver = {
    ...studioBreakpoints,
    observeBreakpoint: (options) => (opening ?? studioBreakpoints).observeBreakpoint(options),
    isBreakpointMatched: (options) => (opening ?? studioBreakpoints).isBreakpointMatched(options),
    observeMediaQuery: (query) => (opening ?? studioBreakpoints).observeMediaQuery(query),
    isMediaQueryMatched: (query) => (opening ?? studioBreakpoints).isMediaQueryMatched(query),
  };
  const injector = createEnvironmentInjector(
    [
      { provide: BREAKPOINT_OBSERVER_PROVIDERS[0].provide, useValue: breakpointsOfOpening },
      { provide: OVERLAY_RUNTIME_PROVIDERS[0].provide, useFactory: () => createFrameRuntime(growsWithOpened) },
      OVERLAY_MANAGER_PROVIDERS,
    ],
    inject(EnvironmentInjector),
  );
  inject(DestroyRef).onDestroy(() => injector.destroy());
  const manager = injector.get(OVERLAY_MANAGER_PROVIDERS[0].provide);

  return {
    openOverlays: manager.openOverlays,
    provide: (pageOf: () => FramePage | null): Provider => ({
      provide: OVERLAY_MANAGER_PROVIDERS[0].provide,
      useFactory: (): OverlayManager => {
        const frameInjector = inject(Injector);
        const breakpoints = injectBreakpointObserver();
        const renderer = injectRenderer();

        return {
          ...manager,
          open: (component, config) => {
            const page = pageOf();
            const asked = config?.container ?? frameBoxOf(host);
            const box = asked && frameBoxOf(asked);
            const container = asked === box ? (page?.location.nativeElement ?? box) : asked;
            if (box) placeFrameScreen(renderer, box);

            // Order: the SDK takes the breakpoints an overlay follows from here while `open` runs, never later.
            opening = breakpoints;
            try {
              return manager.open(component, {
                ...config,
                container,
                injector: config?.injector ?? config?.viewContainerRef?.injector ?? page?.injector ?? frameInjector,
              });
            } finally {
              opening = null;
            }
          },
        };
      },
    }),
  };
};
