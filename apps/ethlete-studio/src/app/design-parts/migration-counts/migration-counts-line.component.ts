import { Component, ViewEncapsulation, input } from '@angular/core';
import { MigrationCounts } from '../../../host/design';
import { SKETCHES_LABELS } from '../../i18n/sketches-labels';

@Component({
  selector: 'ethlete-migration-counts-line',
  template: `
    <div class="flex w-130 max-w-full min-w-0 flex-col gap-space-1" data-mc-line>
      <p class="m-0 flex min-w-0 items-baseline gap-x-space-2 text-ui-md text-et-surface-text">
        <span class="truncate font-ui-medium">{{ counts().page }}</span>
        <span class="flex-none">{{ LABELS.today(counts()) }}</span>
      </p>
      <p class="m-0 text-ui-sm text-et-surface-text-muted">{{ LABELS.fresh(counts()) }}</p>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'contents' },
})
export class MigrationCountsLineComponent {
  public counts = input.required<Omit<MigrationCounts, 'went'>>();
  protected readonly LABELS = SKETCHES_LABELS.migration;
}
