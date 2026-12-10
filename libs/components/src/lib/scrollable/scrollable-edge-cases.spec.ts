import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import '../../test-helpers';
import { fakeElementScroll, fakeIntersectionObserver, fakeLayout, fakeResizeObserver } from '../testing/fake-layout';
import { ScrollableDirective } from './headless/scrollable.directive';
import { ScrollableNavigationComponent } from './headless/scrollable-navigation.component';
import { ScrollableDirection } from './headless/scrollable.types';
import { SCROLLABLE_IMPORTS, SCROLLABLE_NAVIGATION_IMPORTS } from './scrollable.imports';
import { createScrollableDriver } from './testing/scrollable-driver';

@Component({
  template: `
    @if (shown()) {
      <et-scrollable
        [direction]="direction()"
        [scrollMargin]="scrollMargin()"
        etScrollableButtons
        etScrollableNavigation
      >
        @for (item of items(); track item) {
          <div class="et-scrollable-item">{{ item }}</div>
        }
      </et-scrollable>
    }
  `,
  imports: [SCROLLABLE_IMPORTS, SCROLLABLE_NAVIGATION_IMPORTS],
})
class TestHostComponent {
  public shown = signal(true);
  public direction = signal<ScrollableDirection>('horizontal');
  public items = signal<number[]>([]);
  public scrollMargin = signal<number | string>(0);
}

const create = async (items: number[] = [], direction: ScrollableDirection = 'horizontal') => {
  const intersections = fakeIntersectionObserver();
  const scroll = fakeElementScroll();

  fakeLayout([{ match: '.et-scrollable-container', clientWidth: 200, clientHeight: 200 }]);
  Object.defineProperty(Element.prototype, 'scrollWidth', { configurable: true, get: () => 800 });
  const scrollHeight = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(800);
  onTestFinished(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollWidth');
    scrollHeight.mockRestore();
  });

  const fixture = TestBed.createComponent(TestHostComponent);

  fixture.componentInstance.items.set(items);
  fixture.componentInstance.direction.set(direction);

  for (let i = 0; i < 2; i++) {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  fixture.detectChanges();

  return { fixture, intersections, scroll, driver: createScrollableDriver(fixture) };
};

const scrollableOf = (fixture: ComponentFixture<TestHostComponent>) =>
  fixture.debugElement.query(By.directive(ScrollableDirective)).injector.get(ScrollableDirective);

const navigationOf = (fixture: ComponentFixture<TestHostComponent>) =>
  fixture.debugElement.query(By.directive(ScrollableNavigationComponent))
    .componentInstance as ScrollableNavigationComponent;

describe('ScrollableDirective edge cases', () => {
  it.each([
    { direction: 'horizontal', writingDirection: 'ltr', property: 'scrollLeft', start: -30, end: 630, max: 600 },
    { direction: 'horizontal', writingDirection: 'rtl', property: 'scrollLeft', start: 30, end: -630, max: -600 },
    { direction: 'vertical', writingDirection: 'ltr', property: 'scrollTop', start: -30, end: 630, max: 600 },
  ] as const)('keeps the fade and arrow off during $direction $writingDirection overscroll', async (testCase) => {
    const { direction, writingDirection, property, start, end, max } = testCase;
    const { fixture, intersections, driver } = await create([0, 1], direction);
    const host = (fixture.nativeElement as HTMLElement).querySelector('et-scrollable')!;
    const container = driver.container()!;
    const startSentinel = container.querySelector('.et-scroll-observer-first-element')!;
    const endSentinel = container.querySelector('.et-scroll-observer-last-element')!;
    const startButton = host.querySelector<HTMLButtonElement>('.et-scrollable-button--start')!;
    const endButton = host.querySelector<HTMLButtonElement>('.et-scrollable-button--end')!;

    const scrollTo = (offset: number) => {
      container[property] = offset;
      container.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
    };

    const expectEdges = (atStart: boolean, atEnd: boolean) => {
      expect.soft(host.classList.contains('et-scrollable--is-at-start')).toBe(atStart);
      expect.soft(host.classList.contains('et-scrollable--is-at-end')).toBe(atEnd);
      expect.soft(startButton.disabled).toBe(atStart);
      expect.soft(endButton.disabled).toBe(atEnd);
    };

    container.style.direction = writingDirection;
    intersections.fire(startSentinel, { isIntersecting: true });
    intersections.fire(endSentinel, { isIntersecting: false });
    scrollTo(0);
    expect(host.classList).toContain('et-scrollable--can-scroll');
    expectEdges(true, false);

    scrollTo(start);
    expectEdges(true, false);

    intersections.fire(startSentinel, { isIntersecting: false });
    fixture.detectChanges();
    expectEdges(true, false);

    scrollTo(max / 2);
    expectEdges(false, false);

    intersections.fire(endSentinel, { isIntersecting: true });
    scrollTo(max);
    expectEdges(false, true);

    scrollTo(end);
    expectEdges(false, true);

    intersections.fire(endSentinel, { isIntersecting: false });
    fixture.detectChanges();
    expectEdges(false, true);
  });

  it('cannot scroll, renders no navigation and pages nowhere without children', async () => {
    const { fixture, scroll } = await create();
    const scrollable = scrollableOf(fixture);

    expect(scrollable.canScroll()).toBe(false);
    expect(fixture.debugElement.query(By.directive(ScrollableNavigationComponent))).toBeNull();

    scrollable.scrollOneItemSize('end');
    scrollable.scrollToElementByIndex({ index: 0 });

    expect(scroll.lastCall()).toBeNull();
  });

  it('ignores an out-of-range or NaN index', async () => {
    const { fixture, scroll } = await create([0]);
    const scrollable = scrollableOf(fixture);

    scrollable.scrollToElementByIndex({ index: -1 });
    scrollable.scrollToElementByIndex({ index: 1 });
    scrollable.scrollToElementByIndex({ index: NaN });

    expect(scroll.lastCall()).toBeNull();
  });

  it('marks the only child active once it intersects', async () => {
    const { fixture, intersections, driver } = await create([0]);

    intersections.fire(driver.children()[0]!, { intersectionRatio: 1 });
    fixture.detectChanges();

    expect(navigationOf(fixture).activeIndex()).toBe(0);
    expect(fixture.nativeElement.querySelector('.et-scrollable-navigation-item--active')).not.toBeNull();
  });

  it('ignores a dot click for a child that is gone', async () => {
    const { fixture, scroll } = await create([0, 1]);
    const navigation = navigationOf(fixture);

    fixture.componentInstance.items.set([0]);
    fixture.detectChanges();
    await fixture.whenStable();
    navigation.scrollToElementViaNavigation(1);

    expect(scroll.lastCall()).toBeNull();
  });

  it('falls back to no scroll margin for a non-numeric value', async () => {
    const { fixture } = await create([0]);

    fixture.componentInstance.scrollMargin.set('wide');
    fixture.detectChanges();

    const scrollable = scrollableOf(fixture);
    const host = fixture.nativeElement.querySelector('et-scrollable') as HTMLElement;

    expect(scrollable.scrollMargin()).toBe(0);
    expect(host.style.getPropertyValue('--_et-scrollable-scroll-margin')).toBe('0px');
  });

  it('can be destroyed with a dot click still waiting for its scroll to settle', async () => {
    const { fixture, intersections, driver } = await create([0, 1, 2]);

    intersections.fire(driver.children()[0]!, { intersectionRatio: 1 });
    fixture.detectChanges();
    navigationOf(fixture).scrollToElementViaNavigation(2);
    fixture.componentInstance.shown.set(false);
    fixture.detectChanges();

    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(fixture.nativeElement.querySelector('et-scrollable')).toBeNull();
  });
});

describe('ScrollableDirective edge mask', () => {
  it('exposes the measured scrollbar size so the edge mask can leave the scrollbar unmasked', async () => {
    const resize = fakeResizeObserver();
    const { fixture } = await create([0, 1, 2]);

    fakeLayout([{ match: '.et-scrollable-container', offsetHeight: 143, clientHeight: 128 }]);
    resize.fire(fixture.nativeElement.querySelector('.et-scrollable-container'));
    fixture.detectChanges();

    const host = fixture.nativeElement.querySelector('et-scrollable') as HTMLElement;

    expect(host.classList).toContain('et-scrollable--masked');
    expect(host.style.getPropertyValue('--_et-scrollable-scrollbar-size')).toBe('15px');
  });
});
