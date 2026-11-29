import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TooltipDirective } from '@ethlete/components';
import { EMPTY, of } from 'rxjs';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import { StudioCodeState } from '../../../host/studio-code';
import { THEMES } from '../../../themes';
import { appConfig } from '../../app.config';
import { injectCodeWatch } from '../../code-watch';

const code = vi.hoisted(() => ({ state: null as StudioCodeState | null, quit: vi.fn() }));

vi.mock('../../../host/studio-code', () => ({
  studioCodeState$: () => of(code.state),
  quitForRebuild$: () => {
    code.quit();

    return of(undefined);
  },
}));

vi.mock('../../../host/window', () => ({
  closeWindow$: () => EMPTY,
  minimizeWindow$: () => EMPTY,
  toggleMaximizeWindow$: () => EMPTY,
  isWindowMaximized$: () => of(false),
  provideWindowChrome: () => [],
}));
import { ShellMainComponent, ShellSection } from './shell-main.component';

const setup = async (panel: 'open' | 'hidden') => {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });

  const fixture = TestBed.createComponent(ShellMainComponent);
  const events: string[] = [];

  fixture.componentRef.setInput('panel', panel);
  fixture.componentInstance.collapse.subscribe(() => events.push('collapse'));
  fixture.componentInstance.sectionChange.subscribe((section: ShellSection) => events.push(`section:${section}`));
  await fixture.whenStable();

  const click = (label: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`nav button[aria-label="${label}"]`)?.click();

  return { events, click, fixture, host: fixture.nativeElement as HTMLElement };
};

describe('ShellMainComponent', () => {
  it('stacks the panel on its own layer above the isolated content', async () => {
    const { host } = await setup('open');
    const main = host.querySelector('main');
    const aside = host.querySelector('aside');

    expect(main?.classList).toContain('isolate');
    expect(aside?.classList).toContain('z-1');
    expect(aside?.classList).toContain('will-change-transform');
    expect(main?.nextElementSibling).toBe(aside);
  });

  describe('side panel width', () => {
    const pointer = (type: string, target: EventTarget, x: number) =>
      target.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: 10, pointerId: 1, button: 0, bubbles: true }));

    const resizeSetup = async (width?: number) => {
      const { host, fixture } = await setup('open');
      const widths: number[] = [];

      if (width !== undefined) fixture.componentRef.setInput('sideWidth', width);
      fixture.componentInstance.sideWidth.subscribe((next: number) => widths.push(next));
      await fixture.whenStable();

      const handle = host.querySelector<HTMLElement>('[role="separator"]');
      const root = host.firstElementChild as HTMLElement;

      return { fixture, handle, root, widths };
    };

    it('labels the handle with its range and current width', async () => {
      const { handle, root } = await resizeSetup(276);

      expect(handle?.getAttribute('aria-label')).toBe('Breite der Seitenleiste');
      expect(handle?.getAttribute('aria-valuemin')).toBe('200');
      expect(handle?.getAttribute('aria-valuemax')).toBe('400');
      expect(handle?.getAttribute('aria-valuenow')).toBe('276');
      expect(root.style.getPropertyValue('--st-side-width')).toBe('276px');
    });

    it('follows a drag inside the range and emits the width on release', async () => {
      const { fixture, handle, root, widths } = await resizeSetup();

      pointer('pointerdown', handle as HTMLElement, 500);
      pointer('pointermove', document, 564);
      await fixture.whenStable();

      expect(root.style.getPropertyValue('--st-side-width')).toBe('312px');
      expect(widths).toEqual([]);

      pointer('pointermove', document, 900);
      pointer('pointerup', document, 900);
      await fixture.whenStable();

      expect(widths).toEqual([400]);
      expect(root.style.getPropertyValue('--st-side-width')).toBe('400px');
    });

    it('goes back to the start width when the browser cancels the drag', async () => {
      const { fixture, handle, root, widths } = await resizeSetup();

      pointer('pointerdown', handle as HTMLElement, 500);
      pointer('pointermove', document, 300);
      pointer('pointercancel', document, 300);
      await fixture.whenStable();

      expect(widths).toEqual([]);
      expect(root.style.getPropertyValue('--st-side-width')).toBe('248px');
    });

    it('steps the width with the arrow keys', async () => {
      const { handle, widths } = await resizeSetup(204);

      handle?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      handle?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      handle?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));

      expect(widths).toEqual([200, 208]);
    });
  });

  it('draws a busy starting screen with a spinner and no restart', async () => {
    const { fixture, host } = await setup('hidden');

    fixture.componentRef.setInput('server', 'starting');
    await fixture.whenStable();

    const screen = host.querySelector('main [aria-busy="true"]');

    expect(screen?.querySelector('h3')?.textContent?.trim()).toBe('Design-Server startet');
    expect(screen?.querySelector('et-spinner')).not.toBeNull();
    expect(screen?.querySelector('button')).toBeNull();
  });

  it.each([
    ['cli-build', 187_000, 'CLI wird gebaut', 'seit 3 min 07 s'],
    ['app-build', 5_400, 'Oberfläche wird gebaut', 'seit 5 s'],
  ] as const)(
    'names the %s phase and its elapsed time on the starting screen',
    async (phase, phaseMs, heading, elapsed) => {
      const { fixture, host } = await setup('hidden');

      fixture.componentRef.setInput('server', 'starting');
      fixture.componentRef.setInput('phase', phase);
      fixture.componentRef.setInput('phaseMs', phaseMs);
      await fixture.whenStable();

      const screen = host.querySelector('main [aria-busy="true"]');

      expect(screen?.querySelector('h3')?.textContent?.trim()).toBe(heading);
      expect(screen?.querySelector('p')?.textContent?.trim()).toBe(elapsed);
    },
  );

  it('names the url of a design server that does not answer and restarts it', async () => {
    const { fixture, host } = await setup('hidden');
    let restarts = 0;

    fixture.componentInstance.restartServer.subscribe(() => restarts++);
    fixture.componentRef.setInput('server', 'unanswered');
    fixture.componentRef.setInput('serverUrl', 'http://localhost:5123');
    await fixture.whenStable();

    const main = host.querySelector('main');

    expect(main?.querySelector('h3')?.textContent?.trim()).toBe('Design-Server antwortet nicht');
    expect(main?.textContent).toContain('Keine Antwort von http://localhost:5123');
    expect(main?.textContent).not.toContain('gestoppt');
    expect(main?.querySelector('[aria-busy]')).toBeNull();

    main?.querySelector('button')?.click();

    expect(restarts).toBe(1);
  });

  it('shows a stopped design server with its log and a restart button', async () => {
    const { fixture, host } = await setup('hidden');
    let restarts = 0;

    fixture.componentInstance.restartServer.subscribe(() => restarts++);
    fixture.componentRef.setInput('server', 'stopped');
    fixture.componentRef.setInput('log', ['This CLI build is stale']);
    await fixture.whenStable();

    const main = host.querySelector('main');

    expect(main?.querySelector('h3')?.textContent?.trim()).toBe('Design-Server gestoppt');

    main?.querySelector('button')?.click();

    expect(restarts).toBe(1);
  });

  it('shows when, where and why the design server crashed and restarts it', async () => {
    const { fixture, host } = await setup('hidden');
    let restarts = 0;

    fixture.componentInstance.restartServer.subscribe(() => restarts++);
    fixture.componentRef.setInput('server', 'crashed');
    fixture.componentRef.setInput('crash', {
      time: '02.03.2027, 23:05:59',
      pid: 7,
      port: 5999,
      path: '/home/someone/a/very/long/checkout/path/.ethlete/cache/design-server-crash.log',
      stack: ['RangeError: Maximum call stack size exceeded', '    at loop (serve.js:1:1)'],
    });
    await fixture.whenStable();

    const main = host.querySelector('main');

    expect(main?.querySelector('[role="alert"] h3')?.textContent?.trim()).toBe('Design-Server abgestürzt');
    expect(main?.textContent).toContain('Abgestürzt am 02.03.2027, 23:05:59 (PID 7, Port 5999)');
    expect(main?.querySelector('pre')?.textContent).toBe(
      'RangeError: Maximum call stack size exceeded\n    at loop (serve.js:1:1)',
    );
    expect(main?.textContent).toContain(
      'Ganzes Log: /home/someone/a/very/long/checkout/path/.ethlete/cache/design-server-crash.log',
    );

    main?.querySelector('button')?.click();

    expect(restarts).toBe(1);
  });

  describe('rail products', () => {
    const products = async () => {
      const setupResult = await setup('open');
      const events: string[] = [];

      setupResult.fixture.componentRef.setInput('products', ['studio', 'studio-lab', 'sdk']);
      setupResult.fixture.componentRef.setInput('logos', { studio: 'data:image/svg+xml;base64,PHN2Zy8+', sdk: null });
      setupResult.fixture.componentInstance.productChange.subscribe((product: string) => events.push(product));
      await setupResult.fixture.whenStable();

      const button = (name: string) =>
        setupResult.host.querySelector<HTMLElement>(`nav button[aria-label="${name}"]`) as HTMLElement;

      return { ...setupResult, events, button };
    };

    it('draws the declared logo as an image and gives products without one two unique letters', async () => {
      const { button } = await products();
      const image = button('studio').querySelector('img');

      expect(image?.getAttribute('src')).toBe('data:image/svg+xml;base64,PHN2Zy8+');
      expect(image?.getAttribute('alt')).toBe('');
      expect(button('studio').textContent?.trim()).toBe('');
      expect(['studio-lab', 'sdk'].map((name) => button(name).textContent?.trim())).toEqual(['Sl', 'Sd']);
      expect(button('sdk').querySelector('img')).toBeNull();
    });

    it('keeps the full name as the accessible name and emits it on click', async () => {
      const { button, events } = await products();

      button('studio-lab').click();

      expect(events).toEqual(['studio-lab']);
    });

    it('names the full product in an SDK tooltip', async () => {
      const { fixture } = await products();
      const tooltips = fixture.debugElement
        .queryAll(By.directive(TooltipDirective))
        .filter((el) => (el.nativeElement as HTMLElement).closest('nav'))
        .map((el) => el.injector.get(TooltipDirective))
        .map((tooltip) => `${tooltip.content()} ${tooltip.placement()}`);

      expect(tooltips).toEqual(['studio right', 'studio-lab right', 'sdk right']);
    });
  });

  // A rail section is a plain button element named by its aria-label.
  it('draws every rail section as a button with an aria-label', async () => {
    const { host } = await setup('open');
    const rail = ['System', 'Flows'].map((label) => host.querySelector(`nav [aria-label="${label}"]`)?.tagName);

    expect(rail).toEqual(['BUTTON', 'BUTTON']);
  });

  it('hides the open panel when the active section is clicked', async () => {
    const { events, click } = await setup('open');

    click('System');

    expect(events).toEqual(['collapse']);
  });

  it('shows the hidden panel again when the active section is clicked', async () => {
    const { events, click } = await setup('hidden');

    click('System');

    expect(events).toEqual(['section:System']);
  });

  it('switches to another section without hiding the panel', async () => {
    const { events, click } = await setup('open');

    click('Flows');

    expect(events).toEqual(['section:Flows']);
  });

  it('draws no Sketches rail item and marks System while a sketch is open', async () => {
    const { host, fixture } = await setup('open');

    fixture.componentRef.setInput('section', 'Sketches');
    await fixture.whenStable();

    const labels = [...host.querySelectorAll('nav button[aria-label]')].map((button) =>
      button.getAttribute('aria-label'),
    );

    expect(labels).not.toContain('Sketches');
    expect(host.querySelector('nav button[aria-current="page"]')?.getAttribute('aria-label')).toBe('System');
  });

  // The Sketches page marks System; a click on that marked item toggles the tree like on Flows.
  it('hides the panel on a click on the marked System item while a sketch is open', async () => {
    const { events, click, fixture } = await setup('open');

    fixture.componentRef.setInput('section', 'Sketches');
    await fixture.whenStable();
    click('System');

    expect(events).toEqual(['collapse']);
  });

  describe('system picker', () => {
    const openPicker = async (product: string, products: string[]) => {
      TestBed.configureTestingModule({
        providers: [provideZonelessChangeDetection(), provideColorThemesWithTailwind4(THEMES)],
      });

      const fixture = TestBed.createComponent(ShellMainComponent);
      const picked: string[] = [];

      fixture.componentRef.setInput('product', product);
      fixture.componentRef.setInput('products', products);
      fixture.componentInstance.productChange.subscribe((name: string) => picked.push(name));
      fixture.componentRef.setInput('systemPicker', 'open');
      await fixture.whenStable();

      const options = () => [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];

      return { fixture, picked, options };
    };

    it('names the open design system in the sidebar head and draws no project switch', async () => {
      const { fixture } = await openPicker('a-very-long-design-system', ['a-very-long-design-system']);
      const head = (fixture.nativeElement as HTMLElement).querySelector('aside header');

      expect(head?.querySelector('button[aria-haspopup="menu"]')?.textContent).toContain('a-very-long-design-system');
      expect((fixture.nativeElement as HTMLElement).querySelector('aside footer')).toBeNull();
    });

    it('lists every design system with the open one checked', async () => {
      const { options } = await openPicker('docs', ['studio', 'docs', 'timetrack', 'bracket']);

      expect(options().map((option) => option.textContent?.trim())).toEqual(['studio', 'docs', 'timetrack', 'bracket']);
      expect(
        options()
          .find((option) => option.getAttribute('aria-checked') === 'true')
          ?.textContent?.trim(),
      ).toBe('docs');
    });

    it('emits another design system and closes', async () => {
      const { fixture, picked, options } = await openPicker('studio', ['studio', 'docs']);

      options()[1]?.click();
      await fixture.whenStable();

      expect(picked).toEqual(['docs']);
      expect(fixture.componentInstance.systemPicker()).toBe('closed');
    });

    it('closes without an event when the open design system is chosen again', async () => {
      const { fixture, picked, options } = await openPicker('studio', ['studio', 'docs']);

      options()[0]?.click();
      await fixture.whenStable();

      expect(picked).toEqual([]);
      expect(fixture.componentInstance.systemPicker()).toBe('closed');
    });
  });

  it('draws the title bar across the full width with the shell product and the update button', async () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideColorThemesWithTailwind4(THEMES)],
    });

    const fixture = TestBed.createComponent(ShellMainComponent);

    fixture.componentRef.setInput('product', 'timetrack');
    fixture.componentRef.setInput('chrome', { os: 'windows', left: [], right: ['close'] });
    fixture.componentRef.setInput('update', true);
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const bar = element.querySelector<HTMLElement>('ethlete-title-bar');

    expect(bar?.classList).toContain('col-span-full');
    expect(bar?.textContent).toContain('timetrack');
    expect(bar?.textContent).toContain('Update');
    expect(element.querySelectorAll('[data-window-button]').length).toBe(1);
  });

  it('leaves the title bar out without window chrome', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });

    const fixture = TestBed.createComponent(ShellMainComponent);

    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('ethlete-title-bar')).toBeNull();
  });

  describe('code notice', () => {
    const OLD = 'a'.repeat(40);
    const NEW = 'b'.repeat(40);
    const running: StudioCodeState = {
      cli: { running: OLD, latest: OLD, dirty: false },
      frontend: { latest: OLD },
      host: { running: OLD, latest: OLD },
    };

    const renderWith = async (state: StudioCodeState) => {
      code.state = state;
      code.quit.mockClear();
      TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });

      const fixture = TestBed.createComponent(ShellMainComponent);
      const restarts = vi.fn();

      fixture.componentRef.setInput('chrome', { os: 'linux', left: [], right: ['close'] });
      TestBed.runInInjectionContext(() => injectCodeWatch()).serverRestarts$.subscribe(restarts);
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();

      const element = fixture.nativeElement as HTMLElement;
      const restart = [...element.querySelectorAll<HTMLButtonElement>('ethlete-title-bar button')].find(
        (button) => button.textContent?.trim() === 'Neu starten',
      );

      const text = element.querySelector('[data-code-notice]')?.textContent?.trim();
      const describedBy = restart?.getAttribute('aria-describedby');
      const hint = describedBy ? document.getElementById(describedBy)?.textContent?.trim() : undefined;

      return { restart, restarts, text, hint };
    };

    it('draws no restart while the server runs the latest commit', async () => {
      const { restart } = await renderWith(running);

      expect(restart).toBeUndefined();
    });

    it('restarts the server after a cli commit', async () => {
      const { restart, restarts } = await renderWith({ ...running, cli: { ...running.cli, latest: NEW } });

      restart?.click();

      expect(restarts).toHaveBeenCalledTimes(1);
      expect(code.quit).not.toHaveBeenCalled();
    });

    it('quits for a rebuild after a host commit', async () => {
      const { restart, restarts } = await renderWith({ ...running, host: { running: OLD, latest: NEW } });

      restart?.click();

      expect(code.quit).toHaveBeenCalledTimes(1);
      expect(restarts).not.toHaveBeenCalled();
    });

    it('names the cause in the restart tooltip', async () => {
      const { text, hint } = await renderWith({ ...running, cli: { ...running.cli, latest: NEW } });

      expect(text).toBeUndefined();
      expect(hint).toBe('CLI geändert - neu starten');
    });

    // The human decided Studio does not show that the CLI copy has uncommitted changes.
    it('draws nothing while the cli has uncommitted changes', async () => {
      const { restart, text, hint } = await renderWith({ ...running, cli: { ...running.cli, dirty: true } });

      expect(restart).toBeUndefined();
      expect(hint).toBeUndefined();
      expect(text ?? '').not.toContain('CLI hat uncommittete Änderungen');
    });
  });
  it('raises the rail logo and the product buttons one surface above the page with the app themes', async () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });

    const fixture = TestBed.createComponent(ShellMainComponent);

    await fixture.whenStable();

    const nav: HTMLElement = fixture.nativeElement.querySelector('nav');
    const raised = [...nav.querySelectorAll('[etautosurface]')].map((el) =>
      [...el.classList].find((name) => name.startsWith('et-surface--')),
    );

    expect(raised).toEqual(Array(4).fill('et-surface--dark-elevated'));
  });
});
