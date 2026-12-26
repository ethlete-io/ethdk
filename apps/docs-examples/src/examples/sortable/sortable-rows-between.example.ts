import { Component, signal, ViewEncapsulation } from '@angular/core';
import { moveItem, SORTABLE_IMPORTS, SortableSortChangeEvent } from '@ethlete/components';

@Component({
  selector: 'app-sortable-rows-between-example',
  template: `
    <ol (sortChange)="sort($event)" class="ranking" etSortableList aria-label="Group A">
      @for (team of teams(); track team) {
        <li [sortableLabel]="team" class="ranking-team" etSortableItem>{{ team }}</li>
        @if ($index === 1) {
          <li class="ranking-cut">Advancing</li>
        }
      }
    </ol>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SORTABLE_IMPORTS],
  styles: `
    .ranking {
      inline-size: min(100%, 360px);
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .ranking-team {
      padding: 12px;
      border-radius: 8px;
    }

    .ranking-cut {
      padding: 4px 12px;
      border-block-start: 1px solid var(--et-surface-border);
      color: var(--et-surface-text-muted);
    }
  `,
})
export class SortableRowsBetweenExampleComponent {
  public teams = signal(['Rovers', 'United', 'Wanderers', 'Athletic']);

  public sort(event: SortableSortChangeEvent) {
    this.teams.update((teams) => moveItem(teams, event));
  }
}
