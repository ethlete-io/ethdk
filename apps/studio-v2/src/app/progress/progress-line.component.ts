import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { currentStepsOf } from './current-steps.mjs';

/** The agent's progress on a sketch as plain steps, the current ones last and emphasised. */
@Component({
  selector: 'et-progress-line',
  template: `
    @if (steps().length) {
      <ol
        class="m-0 flex list-none flex-wrap items-center gap-space-2 p-0 text-ui-sm *:not-last:after:ms-space-2 *:not-last:after:content-['·']"
        aria-label="Fortschritt"
      >
        @for (step of split().earlier; track $index) {
          <li class="text-et-surface-text-muted">{{ step }}</li>
        }
        @for (step of split().current; track $index; let last = $last) {
          <li [attr.aria-current]="last ? 'step' : null" class="font-ui-medium text-et-surface-text">{{ step }}</li>
        }
      </ol>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'block', 'data-progress': '' },
})
export class ProgressLineComponent {
  public steps = input<string[]>([]);

  protected split = computed(() => currentStepsOf(this.steps()));
}
