import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { injectViewportDimensions } from '@ethlete/core';
import { InspectMark } from './inspect-dom';

/** Drawn in screen pixels outside the scaled layer, so it reads the same at every zoom and moves nothing on the page. */
@Component({
  selector: 'et-inspect-mark',
  template: `
    @if (mark(); as mark) {
      <div
        [style.left.px]="mark.left"
        [style.top.px]="mark.top"
        [style.width.px]="mark.width"
        [style.height.px]="mark.height"
        class="fixed outline-2 outline-et-tone-brand-fill"
        data-inspect-mark
      ></div>
      <div [style.top.px]="labelTop()" [style.height.px]="LABEL_HEIGHT" class="fixed inset-x-0 z-10 flex">
        <div [style.width.px]="mark.left" class="min-w-0"></div>
        <span
          class="max-w-full shrink-0 truncate bg-et-tone-brand-fill px-1.5 py-0.5 text-xs leading-4 text-et-tone-brand-on-fill"
          data-inspect-label
          >{{ mark.name }} · {{ mark.size }}</span
        >
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'pointer-events-none contents', 'aria-hidden': 'true' },
})
export class InspectMarkComponent {
  private viewport = injectViewportDimensions();
  public mark = input.required<InspectMark | null>();
  protected readonly LABEL_HEIGHT = 20;

  /** Above the element, below it where the window ends above, and inside it only where neither has room. */
  protected labelTop = computed(() => {
    const mark = this.mark();
    if (!mark) return 0;
    const above = mark.top - this.LABEL_HEIGHT;
    const below = mark.top + mark.height;
    if (above >= 0) return above;

    return below + this.LABEL_HEIGHT <= (this.viewport().client?.height ?? 0) ? below : Math.max(0, mark.top);
  });
}
