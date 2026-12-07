import { Component, ViewEncapsulation, computed, input } from '@angular/core';
import { MigrationCounts } from '../../../host/design';
import { MigrationCountsPageComponent, termWidthOf } from './migration-counts-page.component';

@Component({
  selector: 'ethlete-migration-counts',
  template: `
    <div class="flex w-130 max-w-full flex-col gap-space-3 p-space-3" data-migration-counts>
      @for (page of counts(); track page.page) {
        <ethlete-migration-counts-page [counts]="page" [termWidth]="termWidth()" />
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [MigrationCountsPageComponent],
  host: { class: 'contents font-ui text-ui-md' },
})
export class MigrationCountsComponent {
  public counts = input<MigrationCounts[]>([]);

  protected termWidth = computed(() => termWidthOf(this.counts()));
}
