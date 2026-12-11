import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import '../../test-helpers';
import { ScrollableDirective } from './headless/scrollable.directive';
import { ScrollableComponent } from './scrollable.component';

describe('ScrollableComponent on the server', () => {
  it('reads no layout for its mask holes', async () => {
    TestBed.configureTestingModule({
      imports: [ScrollableComponent],
      providers: [{ provide: PLATFORM_ID, useValue: 'server' }],
    });

    const fixture = TestBed.createComponent(ScrollableComponent);
    fixture.detectChanges();

    const scrollable = fixture.debugElement.injector.get(ScrollableDirective);
    const element = document.createElement('div');
    const read = vi.fn(() => {
      throw new TypeError('getBoundingClientRect is not a function');
    });
    element.getBoundingClientRect = read;
    scrollable.registerMaskHole({ element, dimensions: signal(null) });

    fixture.detectChanges();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(read).not.toHaveBeenCalled();
  });
});
