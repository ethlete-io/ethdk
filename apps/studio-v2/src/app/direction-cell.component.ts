import { NgComponentOutlet } from '@angular/common';
import { Component, input, resource, Type, ViewEncapsulation } from '@angular/core';
import { DirectionSummary } from './sketch.types';

@Component({
  selector: 'et-direction-cell',
  template: `
    <h3
      class="m-0 self-start rounded-full px-space-2 py-0.5 font-ui-medium text-ui-xs text-et-surface-text shadow-[0_0_0_1px_var(--et-surface-border)]"
      data-sk-head-name
    >
      <span class="block cap-trim">{{ direction().key }}</span>
    </h3>
    <div class="relative min-w-60 self-start bg-et-surface-background" data-sk-frame>
      @if (!direction().entry) {
        <p class="m-0 p-space-3 text-ui-sm text-et-surface-text-muted">old format, not renderable</p>
      } @else if (component.error()) {
        <p class="m-0 p-space-3 text-ui-sm text-et-surface-text-muted" role="alert">{{ component.error() }}</p>
      } @else if (component.value(); as type) {
        <ng-container *ngComponentOutlet="type" />
      }
      <span
        class="pointer-events-none absolute inset-0 shadow-[0_0_0_0.1rem_var(--et-surface-border)]"
        data-frame-border
      ></span>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [NgComponentOutlet],
  host: {
    class:
      'flex min-w-0 flex-col gap-space-5 rounded-control-md p-space-3 data-selected:shadow-[0_0_0_2px_var(--et-tone-fill)]',
  },
})
export class DirectionCellComponent {
  public direction = input.required<DirectionSummary>();

  protected component = resource({
    params: () => this.direction().entry ?? undefined,
    loader: ({ params }) =>
      import(/* @vite-ignore */ `/@fs${params}`).then((module: { default: Type<unknown> }) => module.default),
  });
}
