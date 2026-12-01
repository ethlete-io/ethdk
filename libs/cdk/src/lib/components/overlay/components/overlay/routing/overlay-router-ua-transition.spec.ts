import { APP_BASE_HREF, BrowserPlatformLocation, PlatformLocation } from '@angular/common';
import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideOverlay } from '../overlay.imports';
import { injectOverlayManager } from '../overlay-manager';
import { dialogOverlayStrategy } from '../strategies';
import { OverlayRouterOutletComponent } from './overlay-router-outlet.component';
import { OVERLAY_ROUTER_CONFIG_TOKEN, OverlayRouterConfig, OverlayRouterService } from './overlay-router';

@Component({ selector: 'et-test-filters-page', template: 'Filters' })
class FiltersPage {}

@Component({ selector: 'et-test-nations-page', template: 'Nations' })
class NationsPage {}

@Component({
  imports: [OverlayRouterOutletComponent],
  template: '<et-overlay-router-outlet />',
})
class FilterOverlay {
  readonly router = inject(OverlayRouterService);
}

const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    TestBed.tick();
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }
};

describe('Overlay router after a browser visual transition', () => {
  beforeEach(() => {
    const { state } = window.history;
    const url = window.location.href;

    onTestFinished(() => window.history.replaceState(state, '', url));

    TestBed.configureTestingModule({
      providers: [
        provideOverlay(),
        provideRouter([{ path: '**', children: [] }]),
        { provide: APP_BASE_HREF, useValue: '/' },
        { provide: PlatformLocation, useClass: BrowserPlatformLocation },
      ],
    });
  });

  it.each([true, false, undefined])('respects popstate hasUAVisualTransition=%s', async (hasUAVisualTransition) => {
    const router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    await router.navigateByUrl('/fc/competitions');

    const pageEntry = { url: router.url, state: window.history.state };
    const leave = vi.fn();
    const ref = TestBed.runInInjectionContext(() =>
      injectOverlayManager().open(FilterOverlay, {
        strategies: () => {
          const breakpoints = dialogOverlayStrategy()();
          const strategy = breakpoints[0]!.strategy;
          const onBeforeLeave = strategy.onBeforeLeave;
          strategy.onBeforeLeave = (context) => {
            leave();
            onBeforeLeave?.(context);
          };

          return breakpoints;
        },
        providers: [
          { provide: OverlayRouterService, useClass: OverlayRouterService, deps: [] },
          {
            provide: OVERLAY_ROUTER_CONFIG_TOKEN,
            useValue: {
              routes: [
                { path: '/', component: FiltersPage },
                { path: '/nations', component: NationsPage },
              ],
            } satisfies OverlayRouterConfig,
          },
        ],
      }),
    );

    await settle();

    const overlayRouter = ref.componentInstance!.router;
    const outlet = document.querySelector('et-overlay-router-outlet')!;
    const rootEntry = { url: router.url, state: window.history.state };

    overlayRouter.navigate('/nations');
    await settle();

    const nationsEntry = { url: router.url, state: window.history.state };
    const transition = hasUAVisualTransition ? 'none' : 'slide';
    const pop = async (entry: typeof rootEntry, expectedRoute?: string) => {
      window.history.replaceState(entry.state, '', entry.url);
      const event = new PopStateEvent('popstate', { state: entry.state });
      if (hasUAVisualTransition !== undefined) {
        Object.defineProperty(event, 'hasUAVisualTransition', { value: hasUAVisualTransition });
      }
      window.dispatchEvent(event);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      TestBed.tick();

      if (expectedRoute) {
        expect(overlayRouter.currentPage()?.path).toBe(expectedRoute);
        expect.soft(outlet.className).toContain(`et-overlay-router-outlet-transition--${transition}`);
        expect
          .soft(outlet.classList.contains('et-overlay-router-outlet-transition--slide'))
          .toBe(!hasUAVisualTransition);
      }

      await settle();
    };

    await pop(rootEntry, '/');
    expect(overlayRouter.currentRoute()).toBe('/');
    expect(overlayRouter.navigationDirection()).toBe('backward');

    await pop(nationsEntry, '/nations');
    expect(overlayRouter.currentRoute()).toBe('/nations');
    expect(overlayRouter.navigationDirection()).toBe('forward');
    expect(outlet.classList.contains('et-overlay-router-outlet-transition--slide')).toBe(true);

    overlayRouter.navigate('/');
    await settle();
    expect(outlet.classList.contains('et-overlay-router-outlet-transition--slide')).toBe(true);

    await pop(pageEntry);
    expect(leave).toHaveBeenCalledTimes(hasUAVisualTransition ? 0 : 1);
    expect(outlet.isConnected).toBe(false);
  });
});
