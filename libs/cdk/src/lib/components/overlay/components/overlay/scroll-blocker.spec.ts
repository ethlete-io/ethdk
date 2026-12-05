import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideOverlay } from './overlay.imports';
import { injectOverlayManager } from './overlay-manager';
import { injectOverlayScrollBlocker } from './scroll-blocker';
import { dialogOverlayStrategy } from './strategies';

@Component({ template: 'overlay content' })
class OverlayContentComponent {}

const settle = async () => {
  for (let i = 0; i < 20; i++) {
    await vi.advanceTimersByTimeAsync(100);
    TestBed.tick();
  }
};

describe('overlay scroll blocker', () => {
  let startUrl = '';

  beforeEach(() => {
    startUrl = location.href;
    vi.useFakeTimers();
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(2000);
    TestBed.configureTestingModule({ providers: [provideOverlay()] });
    TestBed.runInInjectionContext(() => injectOverlayScrollBlocker());
    TestBed.tick();
  });

  afterEach(async () => {
    await settle();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.documentElement.removeAttribute('style');
    history.replaceState(null, '', startUrl);
  });

  const openAt = (path: string) => {
    history.pushState(null, '', path);

    const ref = TestBed.runInInjectionContext(() =>
      injectOverlayManager().open(OverlayContentComponent, { strategies: dialogOverlayStrategy() }),
    );

    TestBed.tick();

    return ref;
  };

  it('restores the scroll position on close if the page moved while locked', async () => {
    const scrollY = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(557);
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const ref = openAt('/team/club/match-history?match-details=1');

    expect(document.documentElement.style.overflow).toBe('hidden');

    scrollY.mockReturnValue(0);
    ref.close();
    await settle();

    expect(scrollToSpy).toHaveBeenCalledWith(expect.any(Number), 557);
  });

  it('does not restore the scroll position on close after a navigation to another path while locked', async () => {
    const scrollY = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(557);
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const ref = openAt('/team/club/match-history?match-details=1');

    expect(document.documentElement.style.overflow).toBe('hidden');

    history.pushState(null, '', '/c/cup');
    scrollY.mockReturnValue(0);
    ref.close();
    await settle();

    expect(document.documentElement.style.overflow).toBe('');
    expect(scrollToSpy).not.toHaveBeenCalled();
  });
});
