import { Component, ElementRef, signal, viewChild, ViewEncapsulation } from '@angular/core';
import { useCursorDragScroll } from '../../recipes';

@Component({
  selector: 'et-sb-cursor-drag-scroll',
  template: `
    <div class="flex flex-col gap-4 p-8 font-sans">
      <div #track class="flex w-160 gap-4 overflow-x-auto" data-testid="track">
        @for (card of cards; track card) {
          <button
            (click)="opened.set(card)"
            class="h-40 w-60 shrink-0 cursor-pointer rounded-lg bg-white/10"
            type="button"
          >
            Card {{ card }}
          </button>
        }
      </div>

      <output data-testid="opened">{{ opened() ?? 'none' }}</output>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
})
export class CursorDragScrollStorybookComponent {
  private track = viewChild.required<ElementRef<HTMLElement>>('track');

  protected cards = [1, 2, 3, 4, 5, 6, 7, 8];
  protected opened = signal<number | null>(null);
  protected dragScroll = useCursorDragScroll(this.track, { allowedDirection: 'horizontal' });
}
