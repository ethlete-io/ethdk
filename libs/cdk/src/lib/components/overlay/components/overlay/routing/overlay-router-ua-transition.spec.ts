import { APP_BASE_HREF, BrowserPlatformLocation, PlatformLocation } from '@angular/common';
import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationCancel, Router, provideRouter } from '@angular/router';
import { Observable, ReplaySubject, filter, firstValueFrom } from 'rxjs';
import { createOverlayHandlerWithQueryParamLifecycle } from '../overlay-handler';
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

@Component({ template: 'Match details' })
class MatchOverlay {}

const injectMatchOverlay = createOverlayHandlerWithQueryParamLifecycle({
  component: MatchOverlay,
  queryParamKey: 'match-details',
  strategies: dialogOverlayStrategy(),
});

@Component({ template: '' })
class MatchOverlayHost {
  readonly opener = injectMatchOverlay();
}

const elementPaints = (element: HTMLElement) => element.isConnected && getComputedStyle(element).opacity !== '0';

const popWithBrowserTransition = (entry: { url: string; state: unknown }, hasUAVisualTransition?: boolean) => {
  window.history.replaceState(entry.state, '', entry.url);
  const event = new PopStateEvent('popstate', { state: entry.state });
  if (hasUAVisualTransition !== undefined) {
    Object.defineProperty(event, 'hasUAVisualTransition', { value: hasUAVisualTransition });
  }
  window.dispatchEvent(event);
};

const overlayPaints = () =>
  [...document.querySelectorAll<HTMLElement>('.cdk-global-overlay-wrapper, .cdk-overlay-backdrop')].some(elementPaints);

const recordPaints = async () => {
  const paints = [overlayPaints()];

  await Promise.resolve();
  paints.push(overlayPaints());

  for (let frame = 0; frame < 3; frame++) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    paints.push(overlayPaints());
    TestBed.tick();
    paints.push(overlayPaints());
  }

  return paints;
};

const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    TestBed.tick();
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }
};

describe('Overlays after a browser visual transition', () => {
  let allowNavigation: boolean | Observable<boolean>;
  beforeEach(() => {
    allowNavigation = true;
    const { state } = window.history;
    const url = window.location.href;

    onTestFinished(() => window.history.replaceState(state, '', url));

    TestBed.configureTestingModule({
      providers: [
        provideOverlay(),
        provideRouter([
          {
            path: '**',
            children: [],
            canActivate: [() => allowNavigation],
            runGuardsAndResolvers: 'paramsOrQueryParamsChange',
          },
        ]),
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
      const host = ref._cdkRef.overlayRef.hostElement;
      expect(elementPaints(host)).toBe(true);
      popWithBrowserTransition(entry, hasUAVisualTransition);

      if (hasUAVisualTransition && !expectedRoute) {
        expect.soft(await recordPaints()).not.toContain(true);
      }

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

  const openRoutedOverlay = async () => {
    const router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    await router.navigateByUrl('/fc/competitions');

    const ref = TestBed.runInInjectionContext(() =>
      injectOverlayManager().open(FilterOverlay, {
        strategies: dialogOverlayStrategy(),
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

    const outlet = document.querySelector('et-overlay-router-outlet')!;
    const [filtersPage, nationsPage] = [...outlet.querySelectorAll<HTMLElement>('.et-overlay-router-outlet-page')];

    return {
      router,
      overlayRouter: ref.componentInstance!.router,
      filtersPage: filtersPage!,
      nationsPage: nationsPage!,
    };
  };

  const transitionClasses = (element: HTMLElement) =>
    [...element.classList].filter((cls) => /^et-animation-(enter|leave)-(from|active|to)$/.test(cls));

  it('switches both pages and the current route in the first frame of a browser-played transition', async () => {
    const { router, overlayRouter, filtersPage, nationsPage } = await openRoutedOverlay();
    const rootEntry = { url: router.url, state: window.history.state };

    overlayRouter.navigate('/nations');
    await settle();
    expect(nationsPage.textContent).toBe('Nations');

    popWithBrowserTransition(rootEntry, true);
    await Promise.resolve();
    TestBed.tick();

    expect.soft(overlayRouter.currentRoute()).toBe('/');
    expect.soft(transitionClasses(filtersPage)).toEqual([]);
    expect.soft(filtersPage.classList).toContain('et-animation-enter-done');
    expect.soft(filtersPage.textContent).toBe('Filters');
    expect.soft(transitionClasses(nationsPage)).toEqual([]);
    expect.soft(nationsPage.classList).toContain('et-animation-leave-done');
    expect.soft(nationsPage.textContent).toBe('');
  });

  it('still animates enter and leave on a regular navigation', async () => {
    const { overlayRouter, filtersPage, nationsPage } = await openRoutedOverlay();

    overlayRouter.navigate('/nations');
    TestBed.tick();

    expect(overlayRouter.currentRoute()).toBe('/');
    expect(nationsPage.classList).toContain('et-animation-enter-from');
    expect(nationsPage.classList).toContain('et-animation-enter-active');
    expect(filtersPage.classList).toContain('et-animation-leave-from');
    expect(filtersPage.classList).toContain('et-animation-leave-active');

    await settle();

    expect(overlayRouter.currentRoute()).toBe('/nations');
    expect(nationsPage.classList).toContain('et-animation-enter-done');
    expect(filtersPage.classList).toContain('et-animation-leave-done');
    expect(filtersPage.textContent).toBe('');
  });

  const openMatchOverlay = async () => {
    const router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    await router.navigateByUrl('/fc/competitions');

    const pageEntry = { url: router.url, state: window.history.state };
    const fixture = TestBed.createComponent(MatchOverlayHost);
    fixture.detectChanges();
    fixture.componentInstance.opener.open('123_0');
    await settle();

    const host = document.querySelector<HTMLElement>('.cdk-global-overlay-wrapper')!;
    expect(elementPaints(host)).toBe(true);
    return { router, pageEntry, host };
  };

  it('shows the target route before the popstate navigation starts', async () => {
    const router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    await router.navigateByUrl('/fc/competitions');

    const ref = TestBed.runInInjectionContext(() =>
      injectOverlayManager().open(FilterOverlay, {
        strategies: dialogOverlayStrategy(),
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
    const activePage = () => outlet.querySelector('.et-overlay-router-outlet-page--active')?.textContent;
    expect(activePage()).toBe('Nations');

    popWithBrowserTransition(rootEntry, true);
    await Promise.resolve();
    TestBed.tick();
    expect(activePage()).toBe('Filters');
    await settle();

    popWithBrowserTransition(nationsEntry, true);
    await Promise.resolve();
    TestBed.tick();
    expect(activePage()).toBe('Nations');
    await settle();
    expect(overlayRouter.currentPage()?.path).toBe('/nations');
    expect(overlayRouter.navigationDirection()).toBe('forward');
  });

  it('hides a query-param overlay through the first frames and removes it', async () => {
    const { pageEntry, host } = await openMatchOverlay();
    const guard = new ReplaySubject<boolean>(1);
    allowNavigation = guard;
    popWithBrowserTransition(pageEntry, true);

    expect.soft(await recordPaints()).not.toContain(true);
    expect(host.isConnected).toBe(true);
    guard.next(true);
    guard.complete();
    expect.soft(await recordPaints()).not.toContain(true);
    expect(host.isConnected).toBe(false);
  });

  it('reveals the query-param overlay again when a route guard cancels the navigation', async () => {
    const { router, pageEntry, host } = await openMatchOverlay();
    const cancelled = firstValueFrom(router.events.pipe(filter((event) => event instanceof NavigationCancel)));
    host.style.setProperty('opacity', '0.75', 'important');

    allowNavigation = false;
    popWithBrowserTransition(pageEntry, true);

    expect.soft(overlayPaints()).toBe(false);
    await cancelled;

    expect(overlayPaints()).toBe(true);
    expect(host.style.getPropertyValue('opacity')).toBe('0.75');
    expect(host.style.getPropertyPriority('opacity')).toBe('important');
    expect(router.parseUrl(router.url).queryParamMap.get('match-details')).toBe('123_0');
  });
});
