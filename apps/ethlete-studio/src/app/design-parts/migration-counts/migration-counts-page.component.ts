import { Component, ViewEncapsulation, computed, input } from '@angular/core';
import { DESCRIPTION_LIST_IMPORTS } from '@ethlete/components';
import { ProvideColorDirective, injectSemanticColorTheme } from '@ethlete/core';
import { MigrationCounts } from '../../../host/design';
import { SKETCHES_LABELS } from '../../i18n/sketches-labels';
import { MigrationCountsLineComponent } from './migration-counts-line.component';

export const termWidthOf = (pages: MigrationCounts[]) =>
  Math.max(0, ...pages.flatMap(({ went }) => went.map(({ drawing }) => drawing.length)));

@Component({
  selector: 'ethlete-migration-counts-page',
  template: `
    <section class="flex w-130 max-w-full min-w-0 flex-col gap-space-1" data-mc-page>
      <ethlete-migration-counts-line [counts]="counts()" />
      @if (counts().went.length) {
        <dl
          [style.--et-description-list-term-min-width]="termMinWidth()"
          class="text-(length:--et-description-list-term-font-size)"
          et-description-list
          data-mc-went
        >
          @for (went of counts().went; track went.drawing) {
            <dt>{{ went.drawing }}</dt>
            @if (went.to === null) {
              <dd>
                <span [etProvideColor]="warningTheme()" class="text-et-tone-text">{{ LABELS.went(went.to) }}</span>
              </dd>
            } @else {
              <dd>{{ LABELS.went(went.to) }}</dd>
            }
          }
        </dl>
      }
    </section>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [DESCRIPTION_LIST_IMPORTS, ProvideColorDirective, MigrationCountsLineComponent],
  host: { class: 'contents' },
})
export class MigrationCountsPageComponent {
  protected warningTheme = injectSemanticColorTheme('warning');

  public counts = input.required<MigrationCounts>();
  public termWidth = input<number>();

  protected termMinWidth = computed(() => `${this.termWidth() ?? termWidthOf([this.counts()])}ch`);
  protected readonly LABELS = SKETCHES_LABELS.migration;
}
