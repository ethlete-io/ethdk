import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChartRect } from '../../chart.types';
import { ChartAnchorDirective } from './chart-anchor.directive';

@Component({
  template: `<svg><svg:rect [etChartAnchor]="rect()" /></svg>`,
  imports: [ChartAnchorDirective],
})
class HostComponent {
  public rect = signal<Pick<ChartRect, 'x' | 'y'> & Partial<ChartRect>>({ x: 12, y: 34 });
}

describe('ChartAnchorDirective', () => {
  const render = (rect: Pick<ChartRect, 'x' | 'y'> & Partial<ChartRect>) => {
    const fixture = TestBed.createComponent(HostComponent);

    fixture.componentInstance.rect.set(rect);
    fixture.detectChanges();

    const element = (fixture.nativeElement as HTMLElement).querySelector('rect');

    return ['x', 'y', 'width', 'height'].map((name) => Number(element?.getAttribute(name)));
  };

  it.each([
    { x: 12, y: 34 },
    { x: 12, y: 34, width: 0, height: 0 },
  ])('gives a point an extent in both directions: %o', (rect) => {
    const [x, y, width, height] = render(rect);

    expect([x, y]).toEqual([12, 34]);
    expect(width).toBeGreaterThan(0);
    expect(height).toBeGreaterThan(0);
  });

  it('keeps the extent it is given and fills in only the zero one', () => {
    const [, , width, height] = render({ x: 12, y: 34, width: 0, height: 80 });

    expect(width).toBeGreaterThan(0);
    expect(width).toBeLessThan(1);
    expect(height).toBe(80);
  });
});
