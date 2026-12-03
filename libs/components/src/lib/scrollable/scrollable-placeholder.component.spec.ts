import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ScrollablePlaceholderComponent } from './scrollable-placeholder.component';
import '../../test-helpers';

@Component({
  template: `
    <et-scrollable-placeholder
      [itemSize]="itemSize()"
      [renderMasks]="renderMasks()"
      [style.--item-gap.px]="12"
      direction="vertical"
      scrollableClass="skeleton-track"
    >
      @for (tile of tiles(); track tile) {
        <div class="tile">{{ tile }}</div>
      }
    </et-scrollable-placeholder>
  `,
  imports: [ScrollablePlaceholderComponent],
})
class PlaceholderConsumerComponent {
  public itemSize = signal<'auto' | 'third'>('auto');
  public renderMasks = signal(true);
  public tiles = signal([1, 2, 3]);
}

describe('ScrollablePlaceholderComponent', () => {
  it('projects consumer tiles and updates layout and fade inputs', () => {
    const fixture = TestBed.createComponent(PlaceholderConsumerComponent);
    fixture.detectChanges();

    const placeholder = fixture.nativeElement.querySelector('et-scrollable-placeholder') as HTMLElement;
    const track = placeholder.querySelector('.skeleton-track') as HTMLElement;

    expect(placeholder.hasAttribute('inert')).toBe(true);
    expect(placeholder.getAttribute('aria-hidden')).toBe('true');
    expect(placeholder.getAttribute('direction')).toBe('vertical');
    expect(placeholder.getAttribute('item-size')).toBe('auto');
    expect(placeholder.hasAttribute('render-masks')).toBe(true);
    expect(placeholder.style.getPropertyValue('--item-gap')).toBe('12px');
    expect([...track.querySelectorAll(':scope > .tile')].map((tile) => tile.textContent)).toEqual(['1', '2', '3']);

    fixture.componentInstance.itemSize.set('third');
    fixture.componentInstance.renderMasks.set(false);
    fixture.componentInstance.tiles.set([1, 4]);
    fixture.detectChanges();

    expect(placeholder.getAttribute('item-size')).toBe('third');
    expect(placeholder.hasAttribute('render-masks')).toBe(false);
    expect([...track.children].map((tile) => tile.textContent)).toEqual(['1', '4']);
  });
});
