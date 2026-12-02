import {
  ApplicationRef,
  Component,
  ComponentRef,
  Directive,
  InjectionToken,
  Injector,
  ViewContainerRef,
  inject,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ColorTheme,
  ProvideColorDirective,
  ProvideSurfaceDirective,
  SurfaceTheme,
  provideColorThemesWithTailwind4,
  provideSurfaceThemesWithTailwind4,
} from '@ethlete/core';
import '../../test-helpers';
import { FakeMatchMedia, fakeMatchMedia } from '../testing/fake-match-media';
import { createOverlayDriver } from '../testing/overlay-driver';
import { OverlayStrategy, anchoredDialogOverlayStrategy, dialogOverlayStrategy } from './strategies';

const BRAND_THEME: ColorTheme = {
  name: 'brand',
  isDefault: true,
  primary: {
    color: {
      default: '0 255 161',
      hover: '76 247 184',
      focus: '76 247 184',
      active: '0 198 126',
      disabled: '0 122 77',
    },
    onColor: {
      default: '0 0 0',
      disabled: '0 36 23',
    },
  },
};

const DANGER_THEME: ColorTheme = {
  name: 'danger',
  type: 'error',
  primary: {
    color: {
      default: '220 38 38',
      hover: '239 68 68',
      focus: '239 68 68',
      active: '185 28 28',
      disabled: '120 52 52',
    },
    onColor: {
      default: '255 255 255',
      disabled: '255 220 220',
    },
  },
};

@Component({ selector: 'et-themed-app-root', template: '', hostDirectives: [ProvideColorDirective] })
class ThemedAppRootComponent {
  colorProvider = inject(ProvideColorDirective);
}

@Component({ template: 'scoped opener', hostDirectives: [ProvideColorDirective] })
class ScopedOpenerComponent {
  colorProvider = inject(ProvideColorDirective);
  viewContainerRef = inject(ViewContainerRef);
  injector = inject(Injector);
}

@Component({ template: 'surfaced opener', hostDirectives: [ProvideSurfaceDirective] })
class SurfacedOpenerComponent {
  surfaceProvider = inject(ProvideSurfaceDirective);
  viewContainerRef = inject(ViewContainerRef);
}

@Component({ template: 'overlay content' })
class OverlayContentComponent {}

@Directive({ selector: '[etTestFeature]', host: { 'data-feature': 'on' } })
class FeatureDirective {
  public host = inject(OverlayContentComponent, { optional: true });
}

describe('OverlayContainerComponent color context', () => {
  let driver: ReturnType<typeof createOverlayDriver>;
  let appRootRef: ComponentRef<ThemedAppRootComponent> | null = null;
  let appRootElement: HTMLElement | null = null;

  beforeEach(() => {
    appRootRef = null;
    appRootElement = null;

    TestBed.configureTestingModule({
      providers: [provideColorThemesWithTailwind4([BRAND_THEME, DANGER_THEME])],
    });

    driver = createOverlayDriver(null, { config: { strategies: dialogOverlayStrategy() } });
  });

  afterEach(() => {
    driver.closeAll();
    appRootRef?.destroy();
    appRootElement?.remove();
  });

  /** Bootstraps the themed root for real - only bootstrapped components register in `ApplicationRef.components`. */
  const bootstrapAppRoot = () => {
    appRootElement = document.createElement('et-themed-app-root');
    document.body.appendChild(appRootElement);

    appRootRef = TestBed.inject(ApplicationRef).bootstrap(ThemedAppRootComponent, appRootElement);
    driver.tick();

    return appRootRef.instance;
  };

  it('adopts a color forced on an app-root host-directive provider when opened outside any element injector', async () => {
    const appRoot = bootstrapAppRoot();

    appRoot.colorProvider.forceColor('brand');
    driver.tick();

    await driver.open(OverlayContentComponent);

    expect(driver.pane()?.classList.contains('et-color--brand')).toBe(true);
  });

  it('keeps following the app-root provider while the overlay is open', async () => {
    const appRoot = bootstrapAppRoot();

    appRoot.colorProvider.forceColor('brand');
    driver.tick();

    await driver.open(OverlayContentComponent);

    appRoot.colorProvider.forceColor('danger');
    driver.tick();

    expect(driver.pane()?.classList.contains('et-color--danger')).toBe(true);

    appRoot.colorProvider.clearForcedColor();
    driver.tick();

    expect(driver.pane()?.classList.contains('et-color--inherited')).toBe(true);
  });

  it('prefers a provider reachable through the configured viewContainerRef over the app-root provider', async () => {
    const appRoot = bootstrapAppRoot();

    appRoot.colorProvider.forceColor('brand');
    driver.tick();

    const openerFixture = TestBed.createComponent(ScopedOpenerComponent);
    openerFixture.detectChanges();
    openerFixture.componentInstance.colorProvider.forceColor('danger');
    openerFixture.detectChanges();

    await driver.open(OverlayContentComponent, {
      viewContainerRef: openerFixture.componentInstance.viewContainerRef,
    });

    expect(driver.pane()?.classList.contains('et-color--danger')).toBe(true);
  });

  it('stays uncolored when no provider exists anywhere', async () => {
    await driver.open(OverlayContentComponent);

    expect(driver.pane()?.classList.contains('et-color--inherited')).toBe(true);
  });
});

const surface = (name: string, elevation: number, isDefault?: boolean): SurfaceTheme => ({
  name,
  type: 'dark',
  elevation,
  isDefault,
  background: '0 0 0',
  color: '255 255 255',
  colorMuted: '180 180 180',
  colorSubtle: '80 80 80',
  border: '40 40 40',
});

const SURFACE_THEMES = [surface('night', 0, true), surface('night-1', 1), surface('night-2', 2)];

describe('OverlayContainerComponent surface elevation', () => {
  let driver: ReturnType<typeof createOverlayDriver>;
  let fakeBreakpoints: FakeMatchMedia;
  let origin: HTMLElement | null = null;

  beforeEach(() => {
    fakeBreakpoints = fakeMatchMedia();
    TestBed.configureTestingModule({ providers: [provideSurfaceThemesWithTailwind4(SURFACE_THEMES)] });

    driver = createOverlayDriver();
  });

  afterEach(() => {
    driver.closeAll();
    origin?.closest('.et-surface--night-1')?.remove();
    origin = null;
  });

  /** A trigger painted on an elevation-1 surface, as it would be inside an open dialog. */
  const createElevatedOrigin = () => {
    const parent = document.createElement('div');
    parent.classList.add('et-surface--night-1');

    const trigger = document.createElement('button');
    parent.appendChild(trigger);
    document.body.appendChild(parent);
    origin = trigger;

    return trigger;
  };

  const surfaceName = () =>
    Array.from(driver.pane()?.classList ?? []).find((cls) => cls.startsWith('et-surface--')) ?? null;

  it('elevates above the trigger when the strategy renders no backdrop', async () => {
    await driver.open(OverlayContentComponent, {
      origin: createElevatedOrigin(),
      strategies: anchoredDialogOverlayStrategy(),
    });

    expect(surfaceName()).toBe('et-surface--night-2');
  });

  it('stacks on the surface under a filled form field, not on its fill', async () => {
    const context = document.createElement('div');
    context.classList.add('et-surface--night');

    const fill = document.createElement('div');
    fill.classList.add('et-surface--night-1');
    fill.setAttribute('data-et-surface-fill', '');

    const trigger = document.createElement('button');
    fill.appendChild(trigger);
    context.appendChild(fill);
    document.body.appendChild(context);

    await driver.open(OverlayContentComponent, { origin: trigger, strategies: anchoredDialogOverlayStrategy() });

    expect(surfaceName()).toBe('et-surface--night-1');

    context.remove();
  });

  it('stacks one level below a fill that has no surface above it', async () => {
    const fill = document.createElement('div');
    fill.classList.add('et-surface--night-1');
    fill.setAttribute('data-et-surface-fill', '');

    const trigger = document.createElement('button');
    fill.appendChild(trigger);
    document.body.appendChild(fill);

    await driver.open(OverlayContentComponent, { origin: trigger, strategies: anchoredDialogOverlayStrategy() });

    expect(surfaceName()).toBe('et-surface--night-1');

    fill.remove();
  });

  it('resets to elevation 1 when the strategy renders a backdrop', async () => {
    await driver.open(OverlayContentComponent, {
      origin: createElevatedOrigin(),
      strategies: dialogOverlayStrategy(),
    });

    expect(surfaceName()).toBe('et-surface--night-1');
  });

  it('re-elevates when a breakpoint switch adds or removes the backdrop', async () => {
    const strategy = (id: string, hasBackdrop: boolean): OverlayStrategy => ({
      id,
      config: { hasBackdrop, positionStrategy: () => ({ kind: 'center' }) },
    });

    await driver.open(OverlayContentComponent, {
      origin: createElevatedOrigin(),
      strategies: () => [
        { strategy: strategy('small', true) },
        { breakpoint: 'md', strategy: strategy('large', false) },
      ],
    });

    expect(surfaceName()).toBe('et-surface--night-1');

    fakeBreakpoints.setMatches('(min-width: 768px)', true);
    TestBed.tick();

    expect(surfaceName()).toBe('et-surface--night-2');

    fakeBreakpoints.setMatches('(min-width: 768px)', false);
    TestBed.tick();

    expect(surfaceName()).toBe('et-surface--night-1');
  });

  it('lets the overlay config override the strategy default', async () => {
    await driver.open(OverlayContentComponent, {
      origin: createElevatedOrigin(),
      strategies: anchoredDialogOverlayStrategy(),
      hasBackdrop: true,
    });

    expect(surfaceName()).toBe('et-surface--night-1');
  });

  it('paints the arrow in the pane background of the surface it settles on', async () => {
    const paint = document.createElement('style');
    paint.textContent =
      '.et-surface--night-1 { background-color: rgb(1, 1, 1); } .et-surface--night-2 { background-color: rgb(2, 2, 2); }';
    document.head.appendChild(paint);

    try {
      const trigger = createElevatedOrigin();
      const context = trigger.parentElement as HTMLElement;
      context.classList.replace('et-surface--night-1', 'et-surface--night');

      await driver.open(OverlayContentComponent, { origin: trigger, strategies: anchoredDialogOverlayStrategy() });

      expect(surfaceName()).toBe('et-surface--night-1');

      context.classList.replace('et-surface--night', 'et-surface--night-1');
      await driver.settle();
      TestBed.tick();

      expect(surfaceName()).toBe('et-surface--night-2');
      expect(driver.pane()?.style.getPropertyValue('--_et-overlay-arrow-pane-background')).toBe('rgb(2, 2, 2)');
    } finally {
      paint.remove();
    }
  });
});

const lightSurface = (name: string, elevation: number, isDefault?: boolean): SurfaceTheme => ({
  ...surface(name, elevation, isDefault),
  type: 'light',
});

describe('OverlayContainerComponent surface type without a provider', () => {
  let driver: ReturnType<typeof createOverlayDriver>;

  beforeEach(() => {
    fakeMatchMedia();
    TestBed.configureTestingModule({
      providers: [
        provideSurfaceThemesWithTailwind4([
          surface('night', 0, true),
          surface('night-1', 1),
          lightSurface('day', 0, true),
          lightSurface('day-1', 1),
        ]),
      ],
    });

    driver = createOverlayDriver();
  });

  afterEach(() => {
    driver.closeAll();
    document.documentElement.style.removeProperty('--et-surface-type');
  });

  const surfaceName = () =>
    Array.from(driver.pane()?.classList ?? []).find((cls) => cls.startsWith('et-surface--')) ?? null;

  it('follows the surface type :root paints', async () => {
    document.documentElement.style.setProperty('--et-surface-type', 'light');

    await driver.open(OverlayContentComponent, { strategies: dialogOverlayStrategy() });

    expect(surfaceName()).toBe('et-surface--day-1');
  });

  it('falls back to dark when :root paints no surface type', async () => {
    await driver.open(OverlayContentComponent, { strategies: dialogOverlayStrategy() });

    expect(surfaceName()).toBe('et-surface--night-1');
  });
});

describe('OverlayContainerComponent surface type of the opener', () => {
  let driver: ReturnType<typeof createOverlayDriver>;

  beforeEach(() => {
    fakeMatchMedia();
    TestBed.configureTestingModule({
      providers: [
        provideSurfaceThemesWithTailwind4([
          surface('night', 0, true),
          surface('night-1', 1),
          lightSurface('day', 0, true),
          lightSurface('day-1', 1),
        ]),
      ],
    });

    driver = createOverlayDriver();
  });

  afterEach(() => driver.closeAll());

  const surfaceName = () =>
    Array.from(driver.pane()?.classList ?? []).find((cls) => cls.startsWith('et-surface--')) ?? null;

  it('follows the opener to another surface type while the overlay is open', async () => {
    const openerFixture = TestBed.createComponent(SurfacedOpenerComponent);
    const opener = openerFixture.componentInstance;

    opener.surfaceProvider.forceSurface('night');
    openerFixture.detectChanges();

    await driver.open(OverlayContentComponent, {
      origin: openerFixture.nativeElement,
      viewContainerRef: opener.viewContainerRef,
      strategies: anchoredDialogOverlayStrategy(),
    });

    expect(surfaceName()).toBe('et-surface--night-1');

    opener.surfaceProvider.forceSurface('day');
    openerFixture.detectChanges();
    driver.tick();

    expect(surfaceName()).toBe('et-surface--day-1');
  });

  it('follows a surface class change on an origin ancestor that no provider reaches', async () => {
    const parent = document.createElement('div');
    const trigger = document.createElement('button');

    parent.classList.add('et-surface--night');
    parent.appendChild(trigger);
    document.body.appendChild(parent);

    await driver.open(OverlayContentComponent, { origin: trigger, strategies: anchoredDialogOverlayStrategy() });

    expect(surfaceName()).toBe('et-surface--night-1');

    parent.classList.replace('et-surface--night', 'et-surface--day');
    await Promise.resolve();
    driver.tick();

    expect(surfaceName()).toBe('et-surface--day-1');

    parent.remove();
  });
});

const CONTENT_SCOPED_TOKEN = new InjectionToken<string>('CONTENT_SCOPED_TOKEN');

@Component({ template: 'scoped content' })
class ScopedContentComponent {
  scoped = inject(CONTENT_SCOPED_TOKEN);
}

describe('OverlayContainerComponent provider context', () => {
  let driver: ReturnType<typeof createOverlayDriver>;

  beforeEach(() => {
    driver = createOverlayDriver(null, {
      config: {
        strategies: dialogOverlayStrategy(),
        providers: [{ provide: CONTENT_SCOPED_TOKEN, useValue: 'scoped value' }],
      },
    });
  });

  afterEach(() => {
    driver.closeAll();
  });

  it('resolves an overlay provider in the content component when opened without an injector', async () => {
    const overlayRef = await driver.open(ScopedContentComponent);

    expect(overlayRef.componentInstance()?.scoped).toBe('scoped value');
  });

  it('resolves an overlay provider in the content component when opened with an injector', async () => {
    const openerFixture = TestBed.createComponent(ScopedOpenerComponent);
    openerFixture.detectChanges();

    const overlayRef = await driver.open(ScopedContentComponent, {
      injector: openerFixture.componentInstance.injector,
    });

    expect(overlayRef.componentInstance()?.scoped).toBe('scoped value');
  });

  it('resolves an overlay provider in the content component when opened from a viewContainerRef', async () => {
    const overlayFixture = TestBed.createComponent(ScopedOpenerComponent);
    overlayFixture.detectChanges();

    const overlayRef = await driver.open(ScopedContentComponent, {
      viewContainerRef: overlayFixture.componentInstance.viewContainerRef,
    });

    expect(overlayRef.componentInstance()?.scoped).toBe('scoped value');
  });
});

describe('OverlayContainerComponent directives', () => {
  let driver: ReturnType<typeof createOverlayDriver>;

  beforeEach(() => {
    driver = createOverlayDriver(null, { config: { strategies: dialogOverlayStrategy() } });
  });

  afterEach(() => {
    driver.closeAll();
  });

  it('applies a directive the open call passed to the content component', async () => {
    await driver.open(OverlayContentComponent, { directives: [FeatureDirective] });

    expect(driver.paneEl('[data-feature="on"]')).not.toBeNull();
  });

  it('opens without one', async () => {
    await driver.open(OverlayContentComponent);

    expect(driver.paneEl('[data-feature="on"]')).toBeNull();
  });
});
