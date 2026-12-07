import { NgComponentOutlet } from '@angular/common';
import { Component, input, resource, Type, ViewEncapsulation } from '@angular/core';
import { DirectionSummary } from './sketch.types';

@Component({
  selector: 'et-direction-cell',
  template: `
    <h3>{{ direction().key }}</h3>
    @if (!direction().entry) {
      <p>old format, not renderable</p>
    } @else if (component.error()) {
      <p>{{ component.error() }}</p>
    } @else if (component.value(); as type) {
      <ng-container *ngComponentOutlet="type" />
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [NgComponentOutlet],
  styles: `
    et-direction-cell {
      display: block;
      min-width: 240px;
    }
  `,
})
export class DirectionCellComponent {
  public direction = input.required<DirectionSummary>();

  protected component = resource({
    params: () => this.direction().entry,
    loader: ({ params }) =>
      import(/* @vite-ignore */ `/@fs${params}`).then((module: { default: Type<unknown> }) => module.default),
  });
}
