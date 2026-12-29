import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { Component, model, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterOutlet } from '@angular/router';
import { injectUnsavedChangesCoordinator } from '@ethlete/core';
import {
  createOverlayOpener,
  createOverlayUnsavedChangesGuard,
  defineQueryParamOverlay,
  dialogOverlayStrategy,
  injectOverlayManager,
  OverlayManagerOpenConfig,
  OverlayUnsavedChangesDismissSources,
  provideOverlay,
  provideOverlayRouter,
} from '../index';
import { Scenario, useScenario } from './harness';

const state: {
  confirms: string[];
  answer: (discard: boolean) => void;
  sources: OverlayUnsavedChangesDismissSources | undefined;
  forms: EditComponent[];
} = { confirms: [], answer: () => undefined, sources: undefined, forms: [] };

@Component({ selector: 'et-scenario-nav-shell', imports: [RouterOutlet], template: '<router-outlet />' })
class ShellComponent {}

@Component({ selector: 'et-scenario-nav-page', template: '' })
class PageComponent {}

@Component({ selector: 'et-scenario-nav-edit', template: 'edit' })
class EditComponent {
  name = signal('Ada');
  guard = createOverlayUnsavedChangesGuard({
    source: this.name,
    tab: false,
    dismissSources: state.sources,
    confirm: (value) => {
      state.confirms.push(value);

      return new Promise<boolean>((resolve) => (state.answer = resolve));
    },
  });

  constructor() {
    state.forms.push(this);
  }
}

@Component({ selector: 'et-scenario-nav-param-edit', template: 'edit' })
class ParamEditComponent extends EditComponent {
  overlayQueryParam = model<string>();
}

const editOverlay = defineQueryParamOverlay({
  component: ParamEditComponent,
  queryParamKey: 'edit',
  strategies: dialogOverlayStrategy(),
});

@Component({ selector: 'et-scenario-nav-opener', template: '' })
class OpenerPageComponent {
  opener = createOverlayOpener(editOverlay);
}

const routes = [
  { path: 'a', component: PageComponent },
  { path: 'b', component: PageComponent },
  { path: 'c', component: PageComponent },
  { path: 'opener', component: OpenerPageComponent },
];

const panes = () => document.querySelectorAll('.et-overlay-runtime-pane').length;

describe('overlay unsaved-changes guard on router navigation', () => {
  const scenario = useScenario({ providers: [provideRouter(routes), provideLocationMocks(), provideOverlay()] });

  beforeEach(() => Object.assign(state, { confirms: [], sources: undefined, forms: [] }));

  const boot = async (s: Scenario) => {
    TestBed.createComponent(ShellComponent);
    const router = s.run(() => TestBed.inject(Router));
    const location = TestBed.inject(Location);

    router.initialNavigation();

    for (const url of ['/a', '/b', '/c']) {
      void router.navigateByUrl(url);
      await s.settle();
    }

    location.back();
    await s.settle();
    expect(router.url).toBe('/b');

    return { router, location };
  };

  const open = async (s: Scenario, config: OverlayManagerOpenConfig<EditComponent> = {}) => {
    const ref = s.run(() => injectOverlayManager()).open(EditComponent, config);
    await s.settle();

    return ref;
  };

  const edit = async (s: Scenario, value = 'Grace') => {
    state.forms.at(-1)?.name.set(value);
    await s.settle();
  };

  const answer = async (s: Scenario, discard: boolean) => {
    state.answer(discard);
    await s.settle();
  };

  it('keeps the overlay, the page and the history when the user stays on a browser back', async () => {
    const s = scenario();
    const { router, location } = await boot(s);
    const ref = await open(s);
    await edit(s);

    location.back();
    await s.settle();
    expect([state.confirms, panes(), router.url]).toEqual([['Grace'], 1, '/b']);

    await answer(s, false);
    expect([panes(), router.url, location.path()]).toEqual([1, '/b', '/b']);
    expect(state.forms.at(-1)?.name()).toBe('Grace');

    ref.forceClose();
    await s.settle();
    location.forward();
    await s.settle();
    expect(router.url).toBe('/c');
    location.back();
    await s.settle();
    location.back();
    await s.settle();
    expect(router.url).toBe('/a');
  });

  it('finishes the same browser back when the user discards', async () => {
    const s = scenario();
    const { router, location } = await boot(s);
    await open(s);
    await edit(s);

    location.back();
    await s.settle();
    await answer(s, true);
    expect([state.confirms.length, panes(), router.url, location.path()]).toEqual([1, 0, '/a', '/a']);

    location.forward();
    await s.settle();
    expect(router.url).toBe('/b');
  });

  it.each([true, false])('holds a router.navigate until the answer (discard: %s)', async (discard) => {
    const s = scenario();
    const { router, location } = await boot(s);
    const ref = await open(s);
    await edit(s);

    const navigated = router.navigateByUrl('/c');
    await s.settle();
    expect([state.confirms.length, panes(), router.url]).toEqual([1, 1, '/b']);

    await answer(s, discard);
    await expect(navigated).resolves.toBe(discard);
    expect([panes(), location.path()]).toEqual(discard ? [0, '/c'] : [1, '/b']);
    ref.forceClose();
    await s.settle();
  });

  it('asks once for two stacked overlays and keeps or closes both', async () => {
    const s = scenario();
    const { router, location } = await boot(s);
    await open(s);
    await edit(s, 'lower');
    await open(s);
    await edit(s, 'upper');

    location.back();
    await s.settle();
    await answer(s, false);
    expect([state.confirms, panes(), router.url]).toEqual([['upper'], 2, '/b']);

    location.back();
    await s.settle();
    await answer(s, true);
    expect([state.confirms, panes(), router.url]).toEqual([['upper', 'upper'], 0, '/a']);
  });

  it('shares the open question with a further navigation', async () => {
    const s = scenario();
    const { router } = await boot(s);
    await open(s);
    await edit(s);

    void router.navigateByUrl('/a');
    await s.settle();
    void router.navigateByUrl('/c');
    await s.settle();
    await answer(s, true);
    expect([state.confirms.length, panes(), router.url]).toEqual([1, 0, '/c']);
  });

  it('does not ask without changes, after a logout, or with the source switched off', async () => {
    const s = scenario();
    const { router } = await boot(s);

    await open(s);
    void router.navigateByUrl('/a');
    await s.settle();
    expect([panes(), router.url]).toEqual([0, '/a']);

    await open(s);
    await edit(s);
    s.run(() => injectUnsavedChangesCoordinator()).abandonAll('logout');
    void router.navigateByUrl('/b');
    await s.settle();
    expect([panes(), router.url]).toEqual([0, '/b']);

    state.sources = { navigation: false };
    await open(s);
    await edit(s);
    void router.navigateByUrl('/c');
    await s.settle();
    expect([panes(), router.url, state.confirms]).toEqual([0, '/c', []]);
  });

  it('does not ask for a navigation that leaves the overlay open', async () => {
    const s = scenario();
    const { router } = await boot(s);
    const ref = await open(s, { closeOnNavigation: false });
    await edit(s);

    void router.navigateByUrl('/a');
    await s.settle();
    void router.navigateByUrl('/a?page=2');
    await s.settle();
    expect([panes(), router.url, state.confirms]).toEqual([1, '/a?page=2', []]);
    ref.forceClose();
    await s.settle();
  });

  it('asks once when the overlay has a synced router of its own', async () => {
    const s = scenario();
    const { router } = await boot(s);
    await open(s, {
      providers: [provideOverlayRouter({ routes: [{ path: '/', component: PageComponent }], syncUrl: true })],
    });
    await edit(s);

    void router.navigateByUrl('/a');
    await s.settle();
    await answer(s, true);
    expect([state.confirms.length, panes(), router.url]).toEqual([1, 0, '/a']);
  });

  it('asks a query-param overlay once, before the page changes', async () => {
    const s = scenario();
    const { router } = await boot(s);
    void router.navigateByUrl('/opener?edit=one');
    await s.settle();
    await edit(s);

    void router.navigateByUrl('/a');
    await s.settle();
    await answer(s, false);
    expect([state.confirms.length, panes(), router.url]).toEqual([1, 1, '/opener?edit=one']);

    void router.navigateByUrl('/a');
    await s.settle();
    await answer(s, true);
    expect([state.confirms.length, panes(), router.url]).toEqual([2, 0, '/a']);
  });
});
