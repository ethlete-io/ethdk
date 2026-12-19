import { Component, input, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';

@Component({
  selector: 'et-canvas-section',
  template: `
    <button
      [attr.aria-expanded]="open()"
      (click)="open.set(!open())"
      class="w-full justify-start"
      et-button
      type="button"
      size="sm"
      variant="transparent"
      color="surface"
    >
      <span class="w-3 text-et-surface-text-muted">{{ open() ? '▾' : '▸' }}</span>
      <span class="text-xs font-semibold">{{ heading() }}</span>
    </button>
    @if (open()) {
      <div class="flex flex-col gap-2 px-3 pb-3">
        <ng-content />
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
  host: { class: 'flex flex-col border-b border-et-surface-border px-1 py-1' },
})
export class CanvasSectionComponent {
  public heading = input.required<string>();
  protected open = signal(true);
}
