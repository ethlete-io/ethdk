import { Component, ElementRef, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { signalElementScrollState } from './element-scroll-state';

@Component({ template: `<div #box><span>a</span></div>`, selector: 'et-scroll-state-host' })
class HostComponent {
  public box = viewChild.required<ElementRef<HTMLElement>>('box');
  public state = signalElementScrollState(this.box);
}

describe('signalElementScrollState', () => {
  const reads: string[] = [];
  let scrollWidth = 10;

  beforeEach(() => {
    reads.length = 0;
    scrollWidth = 10;

    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true,
      get() {
        reads.push('scrollWidth');
        return scrollWidth;
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 5 });
  });

  afterEach(() => {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)['scrollWidth'];
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)['clientWidth'];
  });

  it('reads scrollWidth in the render read phase, not when the signal is read', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const count = reads.length;
    expect(fixture.componentInstance.state().canScrollHorizontally).toBe(true);
    expect(fixture.componentInstance.state().canScroll).toBe(true);
    expect(reads.length).toBe(count);

    const el = fixture.componentInstance.box().nativeElement;
    el.appendChild(document.createElement('b'));
    await new Promise((resolve) => setTimeout(resolve));
    scrollWidth = 3;

    expect(fixture.componentInstance.state().canScrollHorizontally).toBe(true);
    expect(reads.length).toBe(count);
  });
});
