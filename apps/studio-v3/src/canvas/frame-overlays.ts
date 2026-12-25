import { inject, InjectionToken, Injector, Provider } from '@angular/core';
import {
  injectOverlayManager,
  OverlayManager,
  OverlayStrategyBreakpoint,
  provideOverlayManager,
} from '@ethlete/components';
import { injectBreakpointObserver, injectRenderer } from '@ethlete/core';
import { frameBoxOf } from '../app/sheet-trigger.directive';
import { placeFrameScreen } from './frame-screen';

const OVERLAY_MANAGER_PROVIDERS = provideOverlayManager() as { provide: InjectionToken<OverlayManager> }[];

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

/** Opens every SDK overlay of the design code below `host` inside the canvas frame `host` sits in, on its screen in view, on the canvas's own overlay manager and with the themes of the page `pageInjector` returns. */
export const provideFrameOverlays = (host: Element, pageInjector: () => Injector | undefined): Provider => ({
  provide: OVERLAY_MANAGER_PROVIDERS[0]?.provide,
  useFactory: (): OverlayManager => {
    const manager = injectOverlayManager({ skipSelf: true });
    const frameInjector = inject(Injector);
    const breakpoints = injectBreakpointObserver();
    const renderer = injectRenderer();

    return {
      ...manager,
      open: (component, config) => {
        const strategies = config?.strategies;
        const container = config?.container ?? frameBoxOf(host);
        const box = container && frameBoxOf(container);
        if (box) placeFrameScreen(renderer, box);

        return manager.open(component, {
          ...config,
          ...(strategies && breakpoints ? { strategies: () => frameStrategyOf(strategies(), breakpoints) } : {}),
          container,
          injector: config?.injector ?? config?.viewContainerRef?.injector ?? pageInjector() ?? frameInjector,
        });
      },
    };
  },
});
