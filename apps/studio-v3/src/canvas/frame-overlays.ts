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
import { OverlayManager, OverlayStrategyBreakpoint, provideOverlayManager } from '@ethlete/components';
import { injectBreakpointObserver, injectRenderer, OverlayRuntime, provideOverlayRuntime } from '@ethlete/core';
import { frameBoxOf } from '../app/sheet-trigger.directive';
import { placeFrameScreen } from './frame-screen';

type FramePage = Pick<ComponentRef<unknown>, 'injector' | 'location'>;
type RootProvider<T> = { provide: InjectionToken<T>; useFactory: () => T };

const OVERLAY_MANAGER_PROVIDERS = provideOverlayManager() as [RootProvider<OverlayManager>];
const OVERLAY_RUNTIME_PROVIDERS = provideOverlayRuntime() as [RootProvider<OverlayRuntime>];

/** The document as a page alone in its window would know it: `container` is its body, and only the events and the focus of its own frame `box` exist. */
const frameDocumentOf = (container: HTMLElement, box: HTMLElement) => {
  const document = container.ownerDocument;
  const heard = new WeakMap<EventListener, EventListener>();
  const isOwn = ({ type, target }: Event) =>
    type.startsWith('key') ? box.hasAttribute('data-operating') : target instanceof Node && box.contains(target);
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

const createFrameRuntime = (): OverlayRuntime => {
  const runtime = OVERLAY_RUNTIME_PROVIDERS[0].useFactory();

  return {
    ...runtime,
    mount: ({ container, ...config }, onMount) => {
      const box = container && frameBoxOf(container);

      return runtime.mount(
        box ? { ...config, document: frameDocumentOf(container, box) } : { ...config, container },
        onMount,
      );
    },
  };
};

/** The one entry of `entries` that holds at the frame's width: the SDK itself would ask the width of the Studio window. */
const frameStrategyOf = (
  entries: OverlayStrategyBreakpoint[],
  frame: NonNullable<ReturnType<typeof injectBreakpointObserver>>,
): OverlayStrategyBreakpoint[] => {
  const sizeOf = ({ breakpoint }: OverlayStrategyBreakpoint) =>
    typeof breakpoint === 'number' ? breakpoint : breakpoint ? frame.getBreakpointSize(breakpoint, 'min') : 0;
  const sorted = [...entries].sort((a, b) => sizeOf(b) - sizeOf(a));
  const held = sorted.find(({ breakpoint }) => !breakpoint || frame.isBreakpointMatched({ min: breakpoint }));
  const entry = held ?? sorted.at(-1);

  return entry ? [{ strategy: entry.strategy }] : [];
};

/** The SDK overlays of the canvas frame `host` sits in, on a stack of their own: they open inside the frame, on its screen in view, and a press or a key in another frame does not reach them. */
export const createFrameOverlays = (host: Element) => {
  const injector = createEnvironmentInjector(
    [{ provide: OVERLAY_RUNTIME_PROVIDERS[0].provide, useFactory: createFrameRuntime }, OVERLAY_MANAGER_PROVIDERS],
    inject(EnvironmentInjector),
  );
  inject(DestroyRef).onDestroy(() => injector.destroy());
  const manager = injector.get(OVERLAY_MANAGER_PROVIDERS[0].provide);

  return {
    openOverlays: manager.openOverlays,
    /** Gives the design code these overlays; they open in the body of the page `pageOf` returns, with its themes. */
    provide: (pageOf: () => FramePage | null): Provider => ({
      provide: OVERLAY_MANAGER_PROVIDERS[0].provide,
      useFactory: (): OverlayManager => {
        const frameInjector = inject(Injector);
        const breakpoints = injectBreakpointObserver();
        const renderer = injectRenderer();

        return {
          ...manager,
          open: (component, config) => {
            const strategies = config?.strategies;
            const page = pageOf();
            const asked = config?.container ?? frameBoxOf(host);
            const box = asked && frameBoxOf(asked);
            const container = asked === box ? (page?.location.nativeElement ?? box) : asked;
            if (box) placeFrameScreen(renderer, box);

            return manager.open(component, {
              ...config,
              ...(strategies && breakpoints ? { strategies: () => frameStrategyOf(strategies(), breakpoints) } : {}),
              container,
              injector: config?.injector ?? config?.viewContainerRef?.injector ?? page?.injector ?? frameInjector,
            });
          },
        };
      },
    }),
  };
};
