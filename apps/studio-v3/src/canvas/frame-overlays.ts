import { inject, InjectionToken, Injector, Provider } from '@angular/core';
import { injectOverlayManager, OverlayManager, provideOverlayManager } from '@ethlete/components';
import { frameBoxOf } from '../app/sheet-trigger.directive';

const OVERLAY_MANAGER_PROVIDERS = provideOverlayManager() as { provide: InjectionToken<OverlayManager> }[];

/** Opens every SDK overlay of the design code below `host` inside the canvas frame `host` sits in, on the canvas's own overlay manager and with the themes of the page `pageInjector` returns. */
export const provideFrameOverlays = (host: Element, pageInjector: () => Injector | undefined): Provider => ({
  provide: OVERLAY_MANAGER_PROVIDERS[0]?.provide,
  useFactory: (): OverlayManager => {
    const manager = injectOverlayManager({ skipSelf: true });
    const frameInjector = inject(Injector);

    return {
      ...manager,
      open: (component, config) =>
        manager.open(component, {
          ...config,
          container: config?.container ?? frameBoxOf(host),
          injector: config?.injector ?? config?.viewContainerRef?.injector ?? pageInjector() ?? frameInjector,
        }),
    };
  },
});
