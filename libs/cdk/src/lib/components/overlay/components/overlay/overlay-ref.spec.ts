import { InteractivityChecker } from '@angular/cdk/a11y';
import { ESCAPE } from '@angular/cdk/keycodes';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideOverlay } from './overlay.imports';
import { injectOverlayManager } from './overlay-manager';
import { dialogOverlayStrategy } from './strategies';

@Component({ template: '<button type="button">inside</button>' })
class DialogContentComponent {}

@Component({ template: '<input aria-label="Search" type="search" /><button type="button">Close</button>' })
class SearchContentComponent {}

@Component({
  template: '<div data-et-scroll-tab-stop tabindex="0">text</div><button type="button">Close</button>',
})
class ScrollTrackContentComponent {}

const open = () => {
  const ref = TestBed.runInInjectionContext(() =>
    injectOverlayManager().open(DialogContentComponent, { strategies: dialogOverlayStrategy() }),
  );
  let closed = false;

  ref.afterClosed().subscribe(() => (closed = true));
  TestBed.tick();

  return { ref, isClosed: () => closed };
};

const pressEscape = () => {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });

  Object.defineProperty(event, 'keyCode', { value: ESCAPE });
  document.body.dispatchEvent(event);
};

const clickBackdrop = (detail = 1) => {
  const backdrop = document.querySelector('.cdk-overlay-backdrop');

  if (!backdrop) throw new Error('no backdrop');

  backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
};

const settle = async () => {
  for (let i = 0; i < 20; i++) {
    await vi.advanceTimersByTimeAsync(100);
    TestBed.tick();
  }
};

describe('OverlayRef close handlers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideOverlay()] });
  });

  afterEach(async () => {
    await settle();
    vi.useRealTimers();
  });

  it('focuses its first tabbable search field before open returns and restores focus on close', async () => {
    const trigger = document.body.appendChild(document.createElement('button'));
    const activation = vi.spyOn(window, 'navigator', 'get').mockReturnValue({
      userActivation: { isActive: true },
    } as Navigator);
    const layout = vi.spyOn(TestBed.inject(InteractivityChecker), 'isVisible').mockReturnValue(true);
    trigger.focus();
    const ref = TestBed.runInInjectionContext(() =>
      injectOverlayManager().open(SearchContentComponent, { strategies: dialogOverlayStrategy() }),
    );
    const focusAtOpen = document.activeElement;
    activation.mockRestore();
    await settle();
    const field = ref._containerInstance.elementRef.nativeElement.querySelector('input');
    const focusAfterEnter = document.activeElement;
    ref.close();
    await settle();
    const focusAfterClose = document.activeElement;
    layout.mockRestore();
    trigger.remove();

    expect(field).not.toBeNull();
    expect(focusAfterEnter).toBe(field);
    expect(focusAtOpen).toBe(field);
    expect(focusAfterClose).toBe(trigger);
  });

  it('opens on its button, not on a scroll track that is only a tab stop', async () => {
    const layout = vi.spyOn(TestBed.inject(InteractivityChecker), 'isVisible').mockReturnValue(true);
    const ref = TestBed.runInInjectionContext(() =>
      injectOverlayManager().open(ScrollTrackContentComponent, { strategies: dialogOverlayStrategy() }),
    );
    await settle();
    const host = ref._containerInstance.elementRef.nativeElement;
    const focusAfterEnter = document.activeElement;
    ref.close();
    layout.mockRestore();

    expect(focusAfterEnter).toBe(host.querySelector('button'));
    expect(host.querySelector('[data-et-scroll-tab-stop]')?.getAttribute('tabindex')).toBe('0');
  });

  it('closes on an Escape pressed right after open', async () => {
    const { isClosed } = open();

    pressEscape();
    await settle();

    expect(isClosed()).toBe(true);
  });

  it('closes on an Escape pressed while the enter animation runs', async () => {
    const { ref, isClosed } = open();

    const lifecycle = ref._containerInstance.animatedLifecycle;

    for (let i = 0; i < 10 && lifecycle.state() === 'init'; i++) {
      await vi.advanceTimersByTimeAsync(16);
      TestBed.tick();
    }

    expect(lifecycle.state()).toBe('entering');

    pressEscape();
    await settle();

    expect(isClosed()).toBe(true);
  });

  it('closes on a backdrop click right after open', async () => {
    const { isClosed } = open();

    clickBackdrop();
    await settle();

    expect(isClosed()).toBe(true);
  });

  it('closes on a backdrop click while the enter animation runs', async () => {
    const { ref, isClosed } = open();

    const lifecycle = ref._containerInstance.animatedLifecycle;

    for (let i = 0; i < 10 && lifecycle.state() === 'init'; i++) {
      await vi.advanceTimersByTimeAsync(16);
      TestBed.tick();
    }

    expect(lifecycle.state()).toBe('entering');

    clickBackdrop();
    await settle();

    expect(isClosed()).toBe(true);
  });

  it('ignores the second click of a double-click while entering', async () => {
    const { ref, isClosed } = open();

    clickBackdrop(2);
    await settle();

    expect(isClosed()).toBe(false);
    expect(ref._containerInstance.animatedLifecycle.state()).not.toBe('init');
  });
});
