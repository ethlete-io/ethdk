import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { injectViewportDimensions } from '@ethlete/core';
import { ComponentMarkComponent } from '../app/component-mark.component';
import { SdkMarkComponent } from '../app/sdk-mark.component';
import { InspectMark } from './inspect-dom';

export const MARK_LABEL_HEIGHT = 20;

/** Above the element, below it where the window ends above, and inside it only where neither has room. */
export const labelTopOf = (mark: Pick<InspectMark, 'top' | 'height'>, viewHeight: number) => {
  const above = mark.top - MARK_LABEL_HEIGHT;
  const below = mark.top + mark.height;
  if (above >= 0) return above;

  return below + MARK_LABEL_HEIGHT <= viewHeight ? below : Math.max(0, mark.top);
};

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
          class="flex max-w-full shrink-0 gap-x-1 bg-et-tone-brand-fill px-1.5 py-0.5 text-xs leading-4 text-et-tone-brand-on-fill"
          data-inspect-label
        >
          @if (mark.sign === 'component') {
            <et-component-mark />
          } @else if (mark.sign === 'sdk') {
            <et-sdk-mark />
          }
          <span class="min-w-0 truncate">{{ mark.name }} · {{ mark.size }}</span>
        </span>
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ComponentMarkComponent, SdkMarkComponent],
  host: { class: 'pointer-events-none contents', 'aria-hidden': 'true' },
})
export class InspectMarkComponent {
  private viewport = injectViewportDimensions();
  public mark = input.required<InspectMark | null>();
  protected readonly LABEL_HEIGHT = MARK_LABEL_HEIGHT;

  protected labelTop = computed(() => {
    const mark = this.mark();

    return mark ? labelTopOf(mark, this.viewport().client?.height ?? 0) : 0;
  });
}
