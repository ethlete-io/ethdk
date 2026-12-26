import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { injectViewportDimensions } from '@ethlete/core';
import { besideMark, ValueRow } from '../app/element-values';
import { labelTopOf, MARK_LABEL_HEIGHT } from './inspect-mark.component';

export type MarkedValues = {
  rows: ValueRow[];
  left: number;
  top: number;
  width: number;
  height: number;
  frameTop: number;
};

/** The values of the marked element, in screen pixels outside the scaled layer; it takes no click. */
@Component({
  selector: 'et-element-values',
  template: `
    @if (values(); as values) {
      <dl
        #field
        [style.left.px]="place()?.left"
        [style.top.px]="place()?.top"
        [class.invisible]="!place()"
        class="fixed m-0 grid w-max max-w-80 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-md border border-et-surface-border bg-et-surface-background px-3 py-2 text-xs leading-4 text-et-surface-text"
        aria-label="Werte"
        data-element-values
      >
        @for (row of values.rows; track row.label) {
          <dt class="text-et-surface-text-muted">{{ row.label }}</dt>
          <dd class="m-0 wrap-anywhere">{{ row.value }}</dd>
        }
      </dl>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'pointer-events-none contents' },
})
export class ElementValuesComponent {
  private viewport = injectViewportDimensions();
  public values = input.required<MarkedValues | null>();
  private field = viewChild<ElementRef<HTMLElement>>('field');
  private size = signal<{ width: number; height: number } | null>(null, {
    equal: (a, b) => a?.width === b?.width && a?.height === b?.height,
  });
  protected place = computed(() => {
    const [mark, size, view] = [this.values(), this.size(), this.viewport().client];
    if (!mark || !size || !view) return null;

    return besideMark(mark, {
      size,
      view,
      frameTop: mark.frameTop,
      tag: { top: labelTopOf(mark, view.height), height: MARK_LABEL_HEIGHT },
    });
  });

  public constructor() {
    afterRenderEffect({
      read: () => {
        this.values();
        const field = this.field()?.nativeElement;
        this.size.set(field ? { width: field.offsetWidth, height: field.offsetHeight } : null);
      },
    });
  }
}
