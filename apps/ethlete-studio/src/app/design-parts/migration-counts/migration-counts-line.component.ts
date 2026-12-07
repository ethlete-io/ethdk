import { Component, ViewEncapsulation, input } from '@angular/core';
import { MigrationCounts } from '../../../host/design';
import { SKETCHES_LABELS } from '../../i18n/sketches-labels';

@Component({
  selector: 'ethlete-migration-counts-line',
  template: `
    <p
      class="m-0 flex w-130 max-w-full min-w-0 items-baseline gap-x-space-2 text-ui-md text-et-surface-text"
      data-mc-line
    >
      <span class="truncate font-ui-medium">{{ counts().page }}</span>
      <span class="flex-none text-et-surface-text-muted">{{ LABELS.today(counts()) }}, {{ LABELS.after }}</span>
    </p>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'contents' },
})
export class MigrationCountsLineComponent {
  public counts = input.required<Omit<MigrationCounts, 'went'>>();
  protected readonly LABELS = SKETCHES_LABELS.migration;
}
