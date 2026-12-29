import { ApplicationRef, Component, effect, inject } from '@angular/core';
import {
  provideRouter,
  Router,
  RouterOutlet,
  Routes,
  withEnabledBlockingInitialNavigation,
  withViewTransitions,
} from '@angular/router';
import {
  injectFragment,
  injectPathParam,
  injectPathParams,
  injectQueryParam,
  injectRoute,
  injectRouteDataItem,
  injectRouterState,
  injectRouteTitle,
  injectUrl,
} from '../index';
import { Scenario, useScenario } from './harness';

const injectReaders = () => {
  const state = injectRouterState();
  const url = injectUrl();
  const route = injectRoute();
  const slug = injectPathParam('slug');
  const tab = injectPathParam('tab');
  const pathParams = injectPathParams();
  const page = injectQueryParam('page');
  const fragment = injectFragment();
  const section = injectRouteDataItem<string>('section');
  const title = injectRouteTitle();

  return () => ({
    url: url(),
    route: route(),
    slug: slug(),
    tab: tab(),
    pathParams: pathParams(),
    statePathParams: state().pathParams,
    page: page(),
    fragment: fragment(),
    section: section(),
    title: title(),
  });
};

type Reading = ReturnType<ReturnType<typeof injectReaders>>;

const log: { shell: (() => Reading)[]; pages: Reading[]; pagesViaShell: Reading[]; tabs: Reading[]; urls: string[] } = {
  shell: [],
  pages: [],
  pagesViaShell: [],
  tabs: [],
  urls: [],
};

@Component({ selector: 'et-scenario-commit-shell', imports: [RouterOutlet], template: '<router-outlet />' })
class ShellComponent {
  constructor() {
    const read = injectReaders();
    const url = injectUrl();

    read();
    log.shell.push(read);
    effect(() => log.urls.push(url()));
  }
}

const logPage = () => {
  log.pages.push(injectReaders()());

  const viaShell = log.shell.at(-1);

  if (viaShell) log.pagesViaShell.push(viaShell());
};

@Component({ selector: 'et-scenario-commit-page', imports: [RouterOutlet], template: '<router-outlet />' })
class PageComponent {
  constructor() {
    logPage();
  }
}

@Component({ selector: 'et-scenario-commit-other', template: '' })
class OtherComponent {
  constructor() {
    logPage();
  }
}

@Component({ selector: 'et-scenario-commit-tab', template: '' })
class TabComponent {
  constructor() {
    log.tabs.push(injectReaders()());
  }
}

const bootShell = async (s: Scenario, url: string) => {
  window.history.replaceState(null, '', url);

  const routes: Routes = [
    {
      path: 'p/:slug',
      component: PageComponent,
      data: { section: 'pages' },
      title: 'Page',
      children: [{ path: ':tab', component: TabComponent, data: { section: 'tabs' }, title: 'Tab' }],
    },
    { path: 'other/:slug', component: OtherComponent, data: { section: 'other' }, title: 'Other' },
    { path: 'blocked/:slug', component: OtherComponent, canActivate: [() => false] },
  ];
  const app = await s.app([provideRouter(routes, withEnabledBlockingInitialNavigation(), withViewTransitions())]);
  const host = document.createElement('et-scenario-commit-shell');

  document.body.append(host);
  app.run(() => inject(ApplicationRef)).bootstrap(ShellComponent, host);
  await s.settle();

  return {
    router: app.run(() => inject(Router)),
    destroy: () => {
      app.destroy();
      host.remove();
      document.head.querySelector('title')?.remove();
    },
  };
};

const runUntilViewTransition = async () => {
  for (let i = 0; i < 20; i++) await new Promise<void>((resolve) => setImmediate(resolve));
};

const PAGE: Reading = {
  url: '/p/about?page=2#top',
  route: '/p/about',
  slug: 'about',
  tab: null,
  pathParams: { slug: 'about' },
  statePathParams: { slug: 'about' },
  page: '2',
  fragment: 'top',
  section: 'pages',
  title: 'Page',
};

const PAGE_WITH_TAB: Reading = {
  ...PAGE,
  url: '/p/about/team?page=2#top',
  route: '/p/about/team',
  tab: 'team',
  pathParams: { slug: 'about', tab: 'team' },
  statePathParams: { slug: 'about', tab: 'team' },
  section: 'tabs',
  title: 'Tab',
};

const OTHER: Reading = {
  url: '/other/news?page=3',
  route: '/other/news',
  slug: 'news',
  tab: null,
  pathParams: { slug: 'news' },
  statePathParams: { slug: 'news' },
  page: '3',
  fragment: null,
  section: 'other',
  title: 'Other',
};

describe('router commit scenarios', () => {
  const originalUrl = window.location.href;
  const scenario = useScenario();

  beforeEach(() => {
    log.shell = [];
    log.pages = [];
    log.pagesViaShell = [];
    log.tabs = [];
    log.urls = [];
  });

  afterEach(() => window.history.replaceState(null, '', originalUrl));

  it('gives a root-outlet component of a blocking first navigation the current values', async () => {
    const app = await bootShell(scenario(), '/p/about?page=2#top');

    expect(log.pages).toEqual([PAGE]);
    expect(log.pagesViaShell).toEqual([PAGE]);

    app.destroy();
  });

  it('gives the root and the nested outlet component of a blocking first navigation the current values', async () => {
    const app = await bootShell(scenario(), '/p/about/team?page=2#top');

    expect(log.pages).toEqual([PAGE_WITH_TAB]);
    expect(log.pagesViaShell).toEqual([PAGE_WITH_TAB]);
    expect(log.tabs).toEqual([PAGE_WITH_TAB]);

    app.destroy();
  });

  it.each([{ skipLocationChange: false }, { skipLocationChange: true }])(
    'gives a component of a later navigation the current values after a read while a view transition starts (%o)',
    async (extras) => {
      const s = scenario();
      const app = await bootShell(s, '/p/about?page=2#top');
      const navigation = app.router.navigateByUrl('/other/news?page=3', extras);

      await runUntilViewTransition();
      expect(app.router.currentNavigation()).not.toBeNull();
      expect(log.shell.at(-1)?.()).toEqual(PAGE);

      await s.settle();
      await navigation;

      expect(log.pages.at(-1)).toEqual(OTHER);
      expect(log.pagesViaShell.at(-1)).toEqual(OTHER);
      expect(log.urls).toEqual(['/', '/p/about?page=2#top', '/other/news?page=3']);

      app.destroy();
    },
  );

  it('keeps the old values when a guard blocks the navigation', async () => {
    const s = scenario();
    const app = await bootShell(s, '/p/about?page=2#top');
    const navigation = app.router.navigateByUrl('/blocked/news?page=3');

    await s.settle();
    await navigation;

    expect(log.shell.at(-1)?.()).toEqual(PAGE);
    expect(log.urls).toEqual(['/', '/p/about?page=2#top']);

    app.destroy();
  });
});
