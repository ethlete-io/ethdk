import { TestBed } from '@angular/core/testing';
import { ScrollableComponent } from './scrollable.component';

describe('ScrollableComponent overscroll', () => {
  it.each([
    { direction: 'horizontal', writingDirection: 'ltr', property: 'scrollLeft', start: -30, end: 630 },
    { direction: 'horizontal', writingDirection: 'rtl', property: 'scrollLeft', start: 30, end: -630 },
    { direction: 'vertical', writingDirection: 'ltr', property: 'scrollTop', start: -30, end: 630 },
  ] as const)(
    'keeps $direction $writingDirection overscroll at the edge when the sentinel leaves',
    async (testCase) => {
      const { direction, writingDirection, property, start, end } = testCase;
      const observers = new Map<Element, IntersectionObserverCallback>();

      vi.stubGlobal(
        'IntersectionObserver',
        class {
          constructor(private callback: IntersectionObserverCallback) {}

          observe(target: Element) {
            observers.set(target, this.callback);
          }

          disconnect = vi.fn();
        },
      );
      vi.stubGlobal(
        'ResizeObserver',
        class {
          observe = vi.fn();
          unobserve = vi.fn();
          disconnect = vi.fn();
        },
      );
      onTestFinished(() => {
        vi.unstubAllGlobals();
      });

      const fixture = TestBed.createComponent(ScrollableComponent);
      fixture.componentRef.setInput('direction', direction);
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const container = host.querySelector<HTMLElement>('.et-scrollable-container')!;
      container.style.direction = writingDirection;
      Object.defineProperties(container, {
        clientWidth: { value: 200 },
        clientHeight: { value: 200 },
        scrollWidth: { value: 800 },
        scrollHeight: { value: 800 },
      });
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await fixture.whenStable();

      const scrollTo = (offset: number) => {
        container[property] = offset;
        container.dispatchEvent(new Event('scroll'));
        fixture.detectChanges();
      };

      const reportSentinelOutside = (edge: 'first' | 'last') => {
        const target = container.querySelector(`.et-scroll-observer-${edge}-element`)!;
        const rect = target.getBoundingClientRect();
        observers.get(target)!(
          [
            {
              target,
              isIntersecting: false,
              intersectionRatio: 0,
              boundingClientRect: rect,
            } as IntersectionObserverEntry,
          ],
          {} as IntersectionObserver,
        );
      };

      reportSentinelOutside('first');
      reportSentinelOutside('last');
      scrollTo(start);
      expect(host.classList).toContain('et-scrollable--can-scroll');
      expect.soft(host.classList).toContain('et-scrollable--is-at-start');
      expect.soft(host.querySelector<HTMLButtonElement>('.et-scrollable-button--start')?.disabled).toBe(true);
      expect.soft(host.classList).not.toContain('et-scrollable--is-at-end');

      scrollTo(end);
      expect.soft(host.classList).toContain('et-scrollable--is-at-end');
      expect.soft(host.querySelector<HTMLButtonElement>('.et-scrollable-button--end')?.disabled).toBe(true);
      expect.soft(host.classList).not.toContain('et-scrollable--is-at-start');
    },
  );
});
