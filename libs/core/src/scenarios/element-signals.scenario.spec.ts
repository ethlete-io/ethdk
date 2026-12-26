import { Component, computed, ElementRef, signal, viewChild, viewChildren } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  signalElementChildren,
  signalElementIntersection,
  signalElementLastScrollDirection,
  signalElementScrollState,
  signalHostElementDimensions,
  signalIsRendered,
} from '../index';
import { useScenario } from './harness';

@Component({
  selector: 'et-scenario-nav',
  template: `
    <nav #nav>
      @for (item of items(); track item) {
        <a [class.active]="item === active()">{{ item }}</a>
      }
    </nav>
  `,
})
class NavComponent {
  items = signal(['home', 'news']);
  active = signal<string | null>(null);
  nav = viewChild.required<ElementRef<HTMLElement>>('nav');
  children = signalElementChildren(this.nav);
  activeChild = computed(() => this.children().find((el) => el.classList.contains('active'))?.textContent ?? null);
}

@Component({
  selector: 'et-scenario-chat',
  template: `
    <div #container class="container">
      <div #loadMore class="load-more"></div>
      @for (message of messages(); track message) {
        <p #message>{{ message }}</p>
      }
    </div>
  `,
})
class ChatComponent {
  messages = signal(['a', 'b']);
  observeMessages = signal(true);
  container = viewChild.required<ElementRef<HTMLElement>>('container');
  loadMore = viewChild<ElementRef<HTMLElement>>('loadMore');
  messageRefs = viewChildren<ElementRef<HTMLElement>>('message');

  loadMoreIntersection = signalElementIntersection(this.loadMore, { root: this.container, threshold: 0.1 });
  messageIntersections = signalElementIntersection(this.messageRefs, { enabled: this.observeMessages });
  scrollState = signalElementScrollState(this.container);
  canScroll = computed(() => this.scrollState().canScrollVertically);
  lastScrollDirection = signalElementLastScrollDirection(this.container);
}

@Component({
  selector: 'et-scenario-overflow-lanes',
  template: `
    @for (lane of lanes; track lane) {
      <div #scroller class="lane"><div class="match"></div></div>
    }
  `,
  styles: '.lane { overflow: auto; }',
})
class OverflowLanesComponent {
  lanes = [1, 2, 3];
  scrollers = viewChildren<ElementRef<HTMLElement>>('scroller');
  scrollStates = this.lanes.map((_, index) => signalElementScrollState(computed(() => this.scrollers()[index])));
}

@Component({
  selector: 'et-scenario-carousel',
  template: '<div #slide></div>',
})
class CarouselComponent {
  watching = signal(false);
  slide = viewChild.required<ElementRef<HTMLElement>>('slide');
  intersections = signalElementIntersection(this.slide, { enabled: this.watching, threshold: 0.001 });
}

@Component({
  selector: 'et-scenario-rail',
  template: `
    @for (item of items(); track item) {
      <div class="rail-item"></div>
    }
    <div #sentinel class="rail-sentinel"></div>
  `,
})
class RailComponent {
  items = signal<number[]>([]);
  watching = signal(true);
  rootMargin = signal('0px');
  sentinel = viewChild.required<ElementRef<HTMLElement>>('sentinel');
  intersection = signalElementIntersection(this.sentinel, { enabled: this.watching, rootMargin: this.rootMargin });
  inView = computed(() => this.intersection()[0]?.isIntersecting ?? null);
}

@Component({
  selector: 'et-scenario-lazy-rail',
  template: '<div #sentinel class="rail-sentinel"></div>',
})
class LazyRailComponent {
  sentinel = viewChild.required<ElementRef<HTMLElement>>('sentinel');
  intersection = signalElementIntersection(this.sentinel, { skipInitialMeasure: true });
  inView = computed(() => this.intersection()[0]?.isIntersecting ?? null);
}

const layOutRailItemsAt100px = (host: HTMLElement) => {
  const sentinel = host.querySelector('.rail-sentinel') as HTMLElement;

  sentinel.getBoundingClientRect = () =>
    DOMRect.fromRect({ x: 0, y: host.querySelectorAll('.rail-item').length * 100, width: 100, height: 10 });
};

@Component({
  selector: 'et-scenario-crop',
  template: '',
  styles: ':host { display: block; }',
})
class CropComponent {
  isRendered = signalIsRendered();
  renderedDuringConstruction = this.isRendered();
  dimensions = signalHostElementDimensions();
  width = computed(() => this.dimensions().client?.width ?? null);
}

const fakeSize = (
  element: HTMLElement,
  size: Partial<Record<'clientWidth' | 'clientHeight' | 'scrollHeight', number>>,
) => {
  for (const [key, value] of Object.entries(size)) {
    Object.defineProperty(element, key, { configurable: true, value });
  }
};

const installFakeResizeObserver = () => {
  const globals = globalThis as { ResizeObserver?: typeof ResizeObserver };
  const original = globals.ResizeObserver;
  const observed = new Map<Element, ResizeObserverCallback>();

  class FakeResizeObserver {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      observed.set(target, this.callback);
    }
    unobserve(target: Element) {
      observed.delete(target);
    }
    disconnect() {
      observed.clear();
    }
  }

  globals.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;

  return {
    observed,
    resize: (target: Element) => observed.get(target)?.([{ target } as ResizeObserverEntry], {} as ResizeObserver),
    restore: () => {
      if (original) globals.ResizeObserver = original;
      else delete globals.ResizeObserver;
    },
  };
};

describe('element signal scenarios', () => {
  const scenario = useScenario();

  it('lists the element children of a nav and follows added items and class changes', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(NavComponent);
    const nav = fixture.componentInstance;

    expect(nav.children()).toEqual([]);

    s.flush();

    expect(nav.children().map((el) => el.textContent?.trim())).toEqual(['home', 'news']);
    expect(nav.activeChild()).toBeNull();

    nav.items.set(['home', 'news', 'shop']);
    s.flush();
    await s.settle();

    expect(nav.children()).toHaveLength(3);

    nav.active.set('news');
    s.flush();
    await s.settle();

    expect(nav.activeChild()?.trim()).toBe('news');

    fixture.destroy();
  });

  it('observes a load-more sentinel inside a scroll container and every rendered message', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(ChatComponent);
    const chat = fixture.componentInstance;

    s.flush();

    const loadMore = chat.loadMore()?.nativeElement as HTMLElement;
    const messages = chat.messageRefs().map((ref) => ref.nativeElement);

    expect(s.observedElements()).toEqual(expect.arrayContaining([loadMore, ...messages]));
    expect(chat.loadMoreIntersection()).toEqual([expect.objectContaining({ target: loadMore, isIntersecting: false })]);

    s.intersect(loadMore, true);

    expect(chat.loadMoreIntersection()).toEqual([
      expect.objectContaining({ target: loadMore, isIntersecting: true, isVisible: true }),
    ]);

    chat.messages.set(['b', 'c']);
    s.flush();

    const [first] = messages;
    const current = chat.messageRefs().map((ref) => ref.nativeElement);

    expect(s.observedElements()).not.toContain(first);
    expect(chat.messageIntersections().map((entry) => entry.target)).toEqual(current);

    chat.observeMessages.set(false);
    s.flush();

    expect(chat.messageIntersections()).toEqual([]);
    expect(s.observedElements()).toEqual([loadMore]);

    fixture.destroy();
  });

  it('preserves the ratio when a carousel slide crosses a 0.001 threshold in one observer entry', () => {
    const s = scenario();
    const Observer = globalThis.IntersectionObserver;
    const ratio = 0.003;

    globalThis.IntersectionObserver = class extends Observer {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        super(
          (entries, observer) =>
            callback(
              entries.map((entry) => ({ ...entry, intersectionRatio: ratio })),
              observer,
            ),
          options,
        );
        expect(options?.threshold).toBe(0.001);
      }
    };

    try {
      const fixture = TestBed.createComponent(CarouselComponent);
      const carousel = fixture.componentInstance;
      s.flush();

      const slide = carousel.slide().nativeElement;
      slide.getBoundingClientRect = () => DOMRect.fromRect({ x: window.innerWidth, width: 1000, height: 100 });
      carousel.watching.set(true);
      s.flush();

      expect(carousel.intersections()[0]).toMatchObject({ isIntersecting: false, intersectionRatio: 0 });

      slide.getBoundingClientRect = () => DOMRect.fromRect({ x: window.innerWidth - 3, width: 1000, height: 100 });
      s.intersect(slide, true);

      expect(carousel.intersections()).toEqual([
        expect.objectContaining({ target: slide, isIntersecting: true, isVisible: true, intersectionRatio: ratio }),
      ]);

      fixture.destroy();
    } finally {
      globalThis.IntersectionObserver = Observer;
    }
  });

  it('preserves the ratio when a carousel slide is already slightly visible on observation', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(CarouselComponent);
    const carousel = fixture.componentInstance;
    s.flush();

    const slide = carousel.slide().nativeElement;
    slide.getBoundingClientRect = () => DOMRect.fromRect({ x: window.innerWidth - 3, width: 1000, height: 100 });
    carousel.watching.set(true);
    s.flush();

    expect(carousel.intersections()).toEqual([
      expect.objectContaining({ target: slide, isIntersecting: true, isVisible: true, intersectionRatio: 0.003 }),
    ]);

    fixture.destroy();
  });

  it('reports a container as scrollable once its content overflows', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(ChatComponent);
    const chat = fixture.componentInstance;

    expect(chat.canScroll()).toBe(false);

    s.flush();

    expect(chat.canScroll()).toBe(false);

    const container = chat.container().nativeElement;
    fakeSize(container, { clientHeight: 100, scrollHeight: 400 });
    chat.messages.set(['a', 'b', 'c']);
    s.flush();
    await s.settle();

    expect(chat.scrollState()).toEqual(
      expect.objectContaining({ canScroll: true, canScrollVertically: true, canScrollHorizontally: false }),
    );

    fixture.destroy();
  });

  it('tracks the last scroll direction of a container with the time it happened', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(ChatComponent);
    const chat = fixture.componentInstance;

    s.flush();

    expect(chat.lastScrollDirection()).toBeNull();

    const container = chat.container().nativeElement;
    const scrollTo = (top: number) => {
      Object.defineProperty(container, 'scrollTop', { configurable: true, value: top });
      container.dispatchEvent(new Event('scroll'));
    };

    scrollTo(200);
    expect(chat.lastScrollDirection()).toEqual({ type: 'down', time: Date.now() });

    s.tick(500);
    scrollTo(50);
    expect(chat.lastScrollDirection()).toEqual({ type: 'up', time: Date.now() });

    fixture.destroy();
  });

  it('reports a lane that overflows on mount as scrollable before the first frame', () => {
    scenario();
    const descriptors = (['scrollWidth', 'clientWidth'] as const).map(
      (property) => [property, Object.getOwnPropertyDescriptor(Element.prototype, property)] as const,
    );

    Object.defineProperties(Element.prototype, {
      scrollWidth: { configurable: true, get: () => 300 },
      clientWidth: { configurable: true, get: () => 100 },
    });
    onTestFinished(() => {
      for (const [property, descriptor] of descriptors) {
        if (descriptor) Object.defineProperty(Element.prototype, property, descriptor);
      }
    });

    const fixture = TestBed.createComponent(OverflowLanesComponent);

    TestBed.tick();

    expect(fixture.componentInstance.scrollStates.map((state) => state().canScrollHorizontally)).toEqual([
      true,
      true,
      true,
    ]);

    fixture.destroy();
  });

  it('reads each lane’s overflow once per frame across separate mutation deliveries', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(OverflowLanesComponent);
    const { scrollStates, scrollers } = fixture.componentInstance;

    s.flush();

    const lanes = scrollers().map(({ nativeElement }) => {
      const readScrollWidth = vi.fn(() => nativeElement.childElementCount * 100);
      const readClientWidth = vi.fn(() => 100);

      Object.defineProperties(nativeElement, {
        scrollWidth: { get: readScrollWidth },
        clientWidth: { get: readClientWidth },
      });

      return { element: nativeElement, readScrollWidth, readClientWidth };
    });

    const readOverflow = () => scrollStates.map((state) => state().canScrollHorizontally);
    expect(readOverflow()).toEqual([false, false, false]);

    for (const overflows of [true, false]) {
      lanes.forEach(({ element }) => {
        if (overflows) element.append(document.createElement('div'));
        else element.lastElementChild?.remove();
      });
      await Promise.resolve();
      readOverflow();

      for (const className of ['scheduled', 'live']) {
        lanes.forEach(({ element }) => element.firstElementChild?.setAttribute('class', className));
        await Promise.resolve();
        readOverflow();
      }

      s.frame();

      expect(readOverflow()).toEqual([overflows, overflows, overflows]);
      for (const { readScrollWidth, readClientWidth } of lanes) {
        expect(readScrollWidth).toHaveBeenCalledTimes(1);
        expect(readClientWidth).toHaveBeenCalledTimes(1);
        readScrollWidth.mockClear();
        readClientWidth.mockClear();
      }
    }

    fixture.destroy();
  });

  it('flips signalIsRendered after the first render and follows the host size', () => {
    const resizeObserver = installFakeResizeObserver();

    try {
      const s = scenario();
      const fixture = TestBed.createComponent(CropComponent);
      const crop = fixture.componentInstance;
      const host = fixture.nativeElement as HTMLElement;

      expect(crop.renderedDuringConstruction).toBe(false);

      s.flush();

      expect(crop.isRendered()).toBe(true);
      expect(crop.width()).toBe(0);
      expect(resizeObserver.observed.has(host)).toBe(true);

      fakeSize(host, { clientWidth: 640, clientHeight: 360 });
      resizeObserver.resize(host);
      s.tick();

      expect(crop.dimensions().client).toEqual({ width: 640, height: 360 });

      fixture.destroy();

      expect(resizeObserver.observed.size).toBe(0);
    } finally {
      resizeObserver.restore();
    }
  });

  it('measures a sentinel after the items rendered with it are laid out', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(RailComponent);
    const rail = fixture.componentInstance;

    rail.watching.set(false);
    s.flush();
    layOutRailItemsAt100px(fixture.nativeElement);

    expect(rail.inView()).toBeNull();

    rail.items.set(Array.from({ length: 20 }, (_, index) => index));
    rail.watching.set(true);
    s.flush();

    expect(rail.inView()).toBe(false);

    fixture.destroy();
  });

  it('waits for the first entry of the browser when the initial measure is skipped', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(LazyRailComponent);
    const rail = fixture.componentInstance;

    s.flush();

    const sentinel = rail.sentinel().nativeElement;

    expect(s.observedElements()).toEqual([sentinel]);
    expect(rail.inView()).toBeNull();

    s.intersect(sentinel, false);

    expect(rail.inView()).toBe(false);

    s.intersect(sentinel, true);

    expect(rail.inView()).toBe(true);

    fixture.destroy();
  });

  it('re-creates its observer when the root margin changes', () => {
    const s = scenario();
    const Observer = globalThis.IntersectionObserver;
    const rootMargins: (string | undefined)[] = [];

    globalThis.IntersectionObserver = class extends Observer {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        super(callback, options);
        rootMargins.push(options?.rootMargin);
      }
    };

    try {
      const fixture = TestBed.createComponent(RailComponent);
      const rail = fixture.componentInstance;

      s.flush();

      const sentinel = rail.sentinel().nativeElement;

      expect(rootMargins).toEqual(['0px']);
      expect(rail.inView()).toBe(true);

      rail.rootMargin.set('200px');
      s.flush();

      expect(rootMargins).toEqual(['0px', '200px']);
      expect(s.observedElements()).toEqual([sentinel]);
      expect(rail.inView()).toBeNull();

      s.intersect(sentinel, false);

      expect(rail.inView()).toBe(false);

      fixture.destroy();
    } finally {
      globalThis.IntersectionObserver = Observer;
    }
  });
});
