import { computed, Directive, input } from '@angular/core';
import { ChartRect } from '../../chart.types';

// Firefox and WebKit report the box of a zero-size SVG shape at the origin of its svg.
const MIN_EXTENT = 0.1;

@Directive({
  selector: '[etChartAnchor]',
  host: {
    '[attr.x]': 'rect().x',
    '[attr.y]': 'rect().y',
    '[attr.width]': 'width()',
    '[attr.height]': 'height()',
  },
})
export class ChartAnchorDirective {
  public rect = input.required<Pick<ChartRect, 'x' | 'y'> & Partial<ChartRect>>({ alias: 'etChartAnchor' });

  protected width = computed(() => Math.max(this.rect().width ?? 0, MIN_EXTENT));
  protected height = computed(() => Math.max(this.rect().height ?? 0, MIN_EXTENT));
}
