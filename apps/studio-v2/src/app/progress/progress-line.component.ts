import { Component, computed, input, ViewEncapsulation } from '@angular/core';

/** The agent's progress on a sketch as plain steps, the latest one last and emphasised. */
@Component({
  selector: 'et-progress-line',
  template: `
    @if (steps().length) {
      <ol class="m-0 flex list-none flex-wrap items-center gap-space-2 p-0 text-ui-sm" aria-label="Fortschritt">
        @for (step of earlier(); track $index) {
          <li class="text-et-surface-text-muted">{{ step }}</li>
          <li class="text-et-surface-text-muted" aria-hidden="true">·</li>
        }
        <li class="font-ui-medium text-et-surface-text" aria-current="step">{{ steps().at(-1) }}</li>
      </ol>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'block', 'data-progress': '' },
})
export class ProgressLineComponent {
  public steps = input<string[]>([]);

  protected earlier = computed(() => this.steps().slice(0, -1));
}
