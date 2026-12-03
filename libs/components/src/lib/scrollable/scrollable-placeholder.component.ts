import { booleanAttribute, Component, input, ViewEncapsulation } from '@angular/core';
import { provideBreakpointInstance, typedBreakpointTransform } from '@ethlete/core';
import { ScrollableDirection, ScrollableItemSize } from './headless/scrollable.types';

/** A static track for skeleton tiles. Project the tiles as direct children. */
@Component({
  selector: 'et-scrollable-placeholder',
  template: `
    <div class="et-scrollable-wrapper">
      <div [class]="scrollableClass()" class="et-scrollable-container">
        @if (itemSize() === 'auto') {
          <div class="et-scroll-observer-first-element"></div>
        }
        <ng-content />
        @if (itemSize() === 'auto') {
          <div class="et-scroll-observer-last-element"></div>
        }
      </div>
    </div>
  `,
  styleUrls: ['./scrollable.component.css', './headless/scrollable-masks.component.css'],
  encapsulation: ViewEncapsulation.None,
  providers: [provideBreakpointInstance(ScrollablePlaceholderComponent)],
  host: {
    class: 'et-scrollable et-scrollable--placeholder',
    inert: '',
    'aria-hidden': 'true',
    '[attr.direction]': 'direction()',
    '[attr.item-size]': 'itemSize()',
    '[attr.render-masks]': 'renderMasks() ? "" : null',
  },
})
export class ScrollablePlaceholderComponent {
  public direction = input('horizontal', {
    transform: typedBreakpointTransform<ScrollableDirection>('horizontal'),
  });
  public itemSize = input('auto', { transform: typedBreakpointTransform<ScrollableItemSize>('auto') });
  public renderMasks = input(true, { transform: booleanAttribute });
  public scrollableClass = input<string | null>(null);
}
