import { afterEveryRender, Component, ElementRef, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { signalElementDimensions } from './element-dimensions';

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];

  constructor(private callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }

  observe = (target: Element) => this.targets.push(target);
  disconnect = () => undefined;
  unobserve = () => undefined;
  targets: Element[] = [];
  trigger = () =>
    this.callback(
      this.targets.map((target) => ({ target }) as ResizeObserverEntry),
      this,
    );
}

@Component({ template: `<div #box></div>`, selector: 'et-dimensions-host' })
class HostComponent {
  public box = viewChild.required<ElementRef<HTMLElement>>('box');
  public dimensions = signalElementDimensions(this.box);

  constructor() {
    afterEveryRender({ write: () => reads.push('write') });
  }
}

const reads: string[] = [];

describe('signalElementDimensions', () => {
  const original = globalThis.ResizeObserver;

  beforeEach(() => {
    reads.length = 0;
    FakeResizeObserver.instances = [];
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;

    for (const name of ['clientWidth', 'scrollWidth', 'offsetWidth'] as const) {
      Object.defineProperty(HTMLElement.prototype, name, {
        configurable: true,
        get() {
          reads.push(name);
          return 10;
        },
      });
    }
  });

  afterEach(() => {
    globalThis.ResizeObserver = original;

    for (const name of ['clientWidth', 'scrollWidth', 'offsetWidth']) {
      delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
    }
  });

  it('measures after the render write phase, not in the change detection pass that follows the first render', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    TestBed.tick();

    expect(reads.at(-1)).toBe('offsetWidth');
    expect(fixture.componentInstance.dimensions().client).toEqual({ width: 10, height: 0 });
  });
});
