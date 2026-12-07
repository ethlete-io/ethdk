import { Component, ElementRef, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { signalElementScrollState } from './element-scroll-state';

@Component({
  selector: 'et-scroll-state-host',
  template: '<div #box [attr.data-scrollable]="state().canScroll"><span></span></div>',
})
class HostComponent {
  public box = viewChild.required<ElementRef<HTMLElement>>('box');
  public state = signalElementScrollState(this.box);
}

describe('signalElementScrollState', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('reads geometry only during ResizeObserver delivery, including after content mutations', async () => {
    let deliveringResize = false;
    let scrollWidth = 140;
    let scrollHeight = 80;
    const readsOutsideDelivery: string[] = [];

    const read = <T>(name: string, value: T): T => {
      if (!deliveringResize) readsOutsideDelivery.push(name);
      return value;
    };

    const scrollWidthGetter = vi
      .spyOn(Element.prototype, 'scrollWidth', 'get')
      .mockImplementation(() => read('scrollWidth', scrollWidth));
    const scrollHeightGetter = vi
      .spyOn(Element.prototype, 'scrollHeight', 'get')
      .mockImplementation(() => read('scrollHeight', scrollHeight));
    const clientWidthGetter = vi
      .spyOn(Element.prototype, 'clientWidth', 'get')
      .mockImplementation(() => read('clientWidth', 100));
    const clientHeightGetter = vi
      .spyOn(Element.prototype, 'clientHeight', 'get')
      .mockImplementation(() => read('clientHeight', 80));
    const getRect = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(() => read('getBoundingClientRect', new DOMRect(10, 20, 100, 80)));

    const observed = new Set<Element>();
    const pending = new Set<Element>();
    let deliverResize: (element: Element) => void = () => undefined;

    class FakeResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        deliverResize = (element) => {
          expect(pending.delete(element)).toBe(true);
          deliveringResize = true;
          try {
            callback([{ target: element } as ResizeObserverEntry], this as unknown as ResizeObserver);
          } finally {
            deliveringResize = false;
          }
        };
      }

      observe(element: Element) {
        if (!observed.has(element)) {
          observed.add(element);
          pending.add(element);
        }
      }

      unobserve(element: Element) {
        observed.delete(element);
        pending.delete(element);
      }

      disconnect() {
        observed.clear();
        pending.clear();
      }
    }

    vi.stubGlobal('ResizeObserver', FakeResizeObserver);

    const fixture = TestBed.createComponent(HostComponent);
    const { state, box } = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    const element = box().nativeElement;

    expect(readsOutsideDelivery).toEqual([]);
    deliverResize(element);
    fixture.detectChanges();
    expect(state()).toMatchObject({
      canScroll: true,
      canScrollHorizontally: true,
      canScrollVertically: false,
      elementDimensions: { client: { width: 100, height: 80 }, scroll: { width: 140, height: 80 } },
    });
    expect(state().elementDimensions.rect?.()).toMatchObject({ x: 10, y: 20, width: 100, height: 80 });

    scrollWidth = 100;
    scrollHeight = 120;
    element.appendChild(document.createElement('b'));
    await Promise.resolve();
    fixture.detectChanges();
    expect(state().canScrollHorizontally).toBe(true);

    deliverResize(element);
    fixture.detectChanges();
    expect(state()).toMatchObject({
      canScroll: true,
      canScrollHorizontally: false,
      canScrollVertically: true,
      elementDimensions: { client: { width: 100, height: 80 }, scroll: { width: 100, height: 120 } },
    });
    expect(state().elementDimensions.rect?.()).toMatchObject({ width: 100, height: 80 });
    expect(readsOutsideDelivery).toEqual([]);
    for (const getter of [scrollWidthGetter, scrollHeightGetter, clientWidthGetter, clientHeightGetter, getRect]) {
      expect(getter).toHaveBeenCalledTimes(2);
    }

    element.appendChild(document.createElement('i'));
    await Promise.resolve();
    fixture.detectChanges();
    expect(pending.has(element)).toBe(true);
    fixture.destroy();
    expect(observed.size).toBe(0);
    expect(pending.size).toBe(0);
  });
});
