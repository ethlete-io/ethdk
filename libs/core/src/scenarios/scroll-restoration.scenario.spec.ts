import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router, RouterOutlet } from '@angular/router';
import { filter, firstValueFrom, Subject, take } from 'rxjs';
import {
  registerScrollRestorationState,
  routerDisableScrollTop,
  routerRestoreScroll,
  setupScrollRestoration,
} from '../index';
import { Scenario, useScenario } from './harness';

const createScroller = () => {
  const el = document.createElement('div');
  const geometry = { top: 0, height: 0 };

  Object.defineProperties(el, {
    scrollTop: { get: () => geometry.top, set: (value: number) => (geometry.top = value) },
    scrollHeight: { get: () => geometry.height },
    clientHeight: { get: () => 100 },
  });

  return { el, geometry };
};

const navigate = async (s: Scenario, url: string, state?: Record<symbol, unknown>) => {
  const router = s.run(() => inject(Router));
  const navigation = router.navigateByUrl(url, { state });

  await s.settle();
  await navigation;
};

describe('scroll restoration scenarios', () => {
  const scenario = useScenario({
    providers: [
      provideRouter([
        { path: 'list', children: [] },
        { path: 'detail', children: [] },
      ]),
      provideLocationMocks(),
    ],
  });

  const leaveListAt = async (s: Scenario, scroller: ReturnType<typeof createScroller>, top: number) => {
    await navigate(s, '/list');
    scroller.geometry.height = 2000;
    scroller.el.scrollTop = top;
    await navigate(s, '/detail');
    scroller.geometry.height = 0;
  };

  it('restores a marked return once the content is tall enough', async () => {
    const s = scenario();
    const scroller = createScroller();
    const c = s.consumer();

    c.run(() => setupScrollRestoration({ scrollElement: scroller.el, restore: { enabled: true } }));
    await leaveListAt(s, scroller, 600);

    expect(scroller.el.scrollTop).toBe(0);

    const router = s.run(() => inject(Router));
    const navigation = router.navigateByUrl('/list', { state: routerRestoreScroll() });

    s.tick();
    await navigation;
    s.frame(3);

    expect(scroller.el.scrollTop).toBe(0);

    scroller.geometry.height = 1000;
    s.frame();

    expect(scroller.el.scrollTop).toBe(600);

    c.destroy();
  });

  it('abandons a pending restoration and hands history.scrollRestoration back when destroyed', async () => {
    const s = scenario();
    const scroller = createScroller();
    const c = s.consumer();

    history.scrollRestoration = 'auto';
    c.run(() => setupScrollRestoration({ scrollElement: scroller.el, restore: { enabled: true } }));

    expect(history.scrollRestoration).toBe('manual');

    await leaveListAt(s, scroller, 600);

    const router = s.run(() => inject(Router));
    const navigation = router.navigateByUrl('/list', { state: routerRestoreScroll() });

    s.tick();
    await navigation;
    s.frame(2);

    expect(s.pendingFrames()).toBeGreaterThan(0);

    c.destroy();

    expect(s.pendingFrames()).toBe(0);
    expect(history.scrollRestoration).toBe('auto');

    scroller.geometry.height = 1000;
    s.flush();

    expect(scroller.el.scrollTop).toBe(0);
  });
});

describe('scroll restoration with routes that disable scroll top', () => {
  const scenario = useScenario({
    providers: [
      provideRouter([
        {
          path: 'team/:teamSlug',
          children: [
            { path: '', children: [], data: routerDisableScrollTop({ asReturnRoute: true }) },
            { path: 'match-history', children: [], data: routerDisableScrollTop() },
          ],
        },
        {
          path: 'c/:competitionSlug',
          children: [
            { path: '', children: [], data: routerDisableScrollTop({ asReturnRoute: true }) },
            { path: 'about', children: [], data: routerDisableScrollTop() },
          ],
        },
      ]),
      provideLocationMocks(),
    ],
  });

  const setup = async (s: Scenario, startUrl: string) => {
    const scroller = createScroller();
    const c = s.consumer();

    c.run(() => setupScrollRestoration({ scrollElement: scroller.el }));
    await navigate(s, startUrl);
    scroller.geometry.height = 2000;
    scroller.el.scrollTop = 557;

    return { scroller, c };
  };

  it('scrolls to top when leaving a flagged page for a flagged page under another parent', async () => {
    const s = scenario();
    const { scroller, c } = await setup(s, '/team/club/match-history?match-details=1');

    await navigate(s, '/c/cup');

    expect(scroller.el.scrollTop).toBe(0);

    scroller.el.scrollTop = 557;
    await navigate(s, '/team/club/match-history');

    expect(scroller.el.scrollTop).toBe(0);

    c.destroy();
  });

  it('scrolls to top when the parent path params change', async () => {
    const s = scenario();
    const { scroller, c } = await setup(s, '/c/cup/about');

    await navigate(s, '/c/other-cup');

    expect(scroller.el.scrollTop).toBe(0);

    c.destroy();
  });

  it('keeps the offset between flagged siblings of the same parent', async () => {
    const s = scenario();
    const { scroller, c } = await setup(s, '/c/cup/about');

    await navigate(s, '/c/cup');

    expect(scroller.el.scrollTop).toBe(557);

    await navigate(s, '/c/cup/about');

    expect(scroller.el.scrollTop).toBe(557);

    c.destroy();
  });
});

describe('scroll restoration state scenarios', () => {
  const scenario = useScenario({
    providers: [
      provideRouter([
        { path: 'list', children: [] },
        { path: 'detail', children: [] },
      ]),
      provideLocationMocks(),
    ],
  });

  it('restores the loaded page count on back navigation before it applies the offset', async () => {
    const s = scenario();
    const scroller = createScroller();
    const c = s.consumer();
    const pagesLoaded = new Subject<void>();
    let pages = 1;
    let restoredWith: number | undefined;

    scroller.geometry.height = 4000;
    s.run(() => inject(Router)).setUpLocationChangeListener();

    c.run(() => {
      setupScrollRestoration({ scrollElement: scroller.el, restore: { enabled: true } });
      registerScrollRestorationState({
        key: 'pages',
        save: () => pages,
        restore: (count) => {
          restoredWith = count;

          return pagesLoaded.pipe(take(1));
        },
      });
    });

    await navigate(s, '/list');
    pages = 3;
    scroller.el.scrollTop = 2500;
    await navigate(s, '/detail');
    pages = 1;
    scroller.el.scrollTop = 0;

    const router = s.run(() => inject(Router));
    const navigated = firstValueFrom(router.events.pipe(filter((event) => event instanceof NavigationEnd)));

    s.run(() => inject(Location)).back();
    s.tick();
    await navigated;
    s.frame(3);
    s.tick(500);

    expect(restoredWith).toBe(3);
    expect(scroller.el.scrollTop).toBe(0);

    pagesLoaded.next();
    s.flush();

    expect(scroller.el.scrollTop).toBe(2500);

    c.destroy();
  });

  it('restores offset and state after a reload of the same url', async () => {
    const s = scenario();
    const scroller = createScroller();
    const routes = [{ path: 'list', children: [] }];
    let pages = 4;
    let restoredWith: number | undefined;

    sessionStorage.clear();
    scroller.geometry.height = 4000;

    const boot = async () => {
      const app = await s.app([provideRouter(routes), provideLocationMocks()]);

      app.run(() => {
        setupScrollRestoration({ scrollElement: scroller.el, restore: { enabled: true, restoreOnReload: true } });
        registerScrollRestorationState({
          key: 'pages',
          save: () => pages,
          restore: (count: number) => {
            restoredWith = count;
          },
        });
      });

      const navigation = app.run(() => inject(Router)).navigateByUrl('/list');

      await s.settle();
      await navigation;

      return app;
    };

    const before = await boot();

    scroller.el.scrollTop = 1800;
    window.dispatchEvent(new Event('pagehide'));
    before.destroy();

    pages = 1;
    scroller.el.scrollTop = 0;

    const after = await boot();

    s.flush();

    expect(restoredWith).toBe(4);
    expect(scroller.el.scrollTop).toBe(1800);
    expect(sessionStorage.getItem('et-scroll-restoration')).toBeNull();

    after.destroy();
  });
});

const nestedOutlet = {
  scroller: createScroller(),
  pagesLoaded: new Subject<void>(),
  restoredWith: [] as number[],
  pages: 1,
};

@Component({ selector: 'et-scenario-catalog', template: '' })
class CatalogPageComponent {
  constructor() {
    registerScrollRestorationState({
      key: 'pages',
      save: () => nestedOutlet.pages,
      restore: (count: number) => {
        nestedOutlet.restoredWith.push(count);

        return nestedOutlet.pagesLoaded.pipe(take(1));
      },
    });
  }
}

@Component({ selector: 'et-scenario-detail', template: '' })
class DetailPageComponent {}

@Component({ selector: 'et-scenario-section', imports: [RouterOutlet], template: '<router-outlet />' })
class SectionComponent {}

@Component({ selector: 'et-scenario-root', imports: [RouterOutlet], template: '<router-outlet />' })
class RootComponent {}

describe('scroll restoration state behind a nested router outlet', () => {
  const scenario = useScenario({
    providers: [
      provideRouter([
        { path: 'shop', component: SectionComponent, children: [{ path: 'catalog', component: CatalogPageComponent }] },
        { path: 'detail', component: DetailPageComponent },
      ]),
      provideLocationMocks(),
    ],
  });

  beforeEach(() => {
    sessionStorage.clear();
    nestedOutlet.scroller = createScroller();
    nestedOutlet.pagesLoaded = new Subject<void>();
    nestedOutlet.restoredWith = [];
    nestedOutlet.pages = 1;
  });

  const setup = (s: Scenario, restoreOnReload: boolean) => {
    const c = s.consumer();

    c.run(() =>
      setupScrollRestoration({
        scrollElement: nestedOutlet.scroller.el,
        restore: { enabled: true, restoreOnReload },
      }),
    );
    TestBed.createComponent(RootComponent);
    s.tick();

    return c;
  };

  it('restores the state of a page that registers after the reload navigation ended', async () => {
    const s = scenario();
    const { scroller } = nestedOutlet;

    sessionStorage.setItem(
      'et-scroll-restoration',
      JSON.stringify({ top: 2500, route: '/shop/catalog', search: '', state: { pages: 7 } }),
    );
    scroller.geometry.height = 400;

    const c = setup(s, true);
    const navigation = s.run(() => inject(Router)).navigateByUrl('/shop/catalog');

    s.tick();
    await navigation;
    s.frame(3);
    s.tick(500);

    expect(nestedOutlet.restoredWith).toEqual([7]);
    expect(scroller.el.scrollTop).toBe(0);

    scroller.geometry.height = 4000;
    nestedOutlet.pagesLoaded.next();
    s.flush();

    expect(scroller.el.scrollTop).toBe(2500);
    expect(nestedOutlet.restoredWith).toEqual([7]);

    c.destroy();
  });

  it('restores the state of a page that registers after a back navigation ended', async () => {
    const s = scenario();
    const { scroller } = nestedOutlet;

    s.run(() => inject(Router)).setUpLocationChangeListener();
    scroller.geometry.height = 4000;

    const c = setup(s, false);

    await navigate(s, '/shop/catalog');
    nestedOutlet.pages = 3;
    scroller.el.scrollTop = 2500;
    await navigate(s, '/detail');
    s.tick();
    nestedOutlet.pages = 1;
    scroller.el.scrollTop = 0;
    scroller.geometry.height = 400;

    const router = s.run(() => inject(Router));
    const navigated = firstValueFrom(router.events.pipe(filter((event) => event instanceof NavigationEnd)));

    s.run(() => inject(Location)).back();
    s.tick();
    await navigated;
    s.frame(3);
    s.tick(500);

    expect(nestedOutlet.restoredWith).toEqual([3]);
    expect(scroller.el.scrollTop).toBe(0);

    scroller.geometry.height = 4000;
    nestedOutlet.pagesLoaded.next();
    s.flush();

    expect(scroller.el.scrollTop).toBe(2500);

    c.destroy();
  });
});
