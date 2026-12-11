import { Component, ElementRef, PLATFORM_ID, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { signalElementScrollState } from '../index';

@Component({ selector: 'et-scenario-server-scroller', template: `<div #scroller></div>` })
class ServerScrollerComponent {
  scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  scrollState = signalElementScrollState(this.scroller);
}

describe('scenario: scroll state on the server', () => {
  it('reads no layout and reports not scrollable', async () => {
    const read = vi.fn(() => 100);
    const spies = [
      vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(read),
      vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(read),
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(read),
      vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(read),
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(read as never),
    ];

    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });

    const fixture = TestBed.createComponent(ServerScrollerComponent);

    fixture.detectChanges();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await fixture.whenStable();

    expect(fixture.componentInstance.scrollState().canScroll).toBe(false);
    spies.forEach((spy) => spy.mockRestore());

    expect(read).not.toHaveBeenCalled();
  });
});
