import { Component, signal, ViewEncapsulation } from '@angular/core';
import {
  ELLIPSIS_VERTICAL_ICON,
  ICON_IMPORTS,
  moveItem,
  provideIcons,
  SORTABLE_IMPORTS,
  SortableSortChangeEvent,
} from '@ethlete/components';

@Component({
  selector: 'app-sortable-default-example',
  template: `
    <ul (sortChange)="sort($event)" class="track-list" etSortableList aria-label="Queue">
      @for (track of tracks(); track track.id) {
        <li [sortableLabel]="track.title" class="track" etSortableItem>
          <span class="track-handle" etSortableHandle><i etIcon="et-ellipsis-vertical"></i></span>
          {{ track.title }}
        </li>
      }
    </ul>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ICON_IMPORTS, SORTABLE_IMPORTS],
  providers: [provideIcons(ELLIPSIS_VERTICAL_ICON)],
  styles: `
    .track-list {
      display: grid;
      gap: 8px;
      inline-size: min(100%, 360px);
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .track {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px;
      border: 1px solid var(--et-surface-border);
      border-radius: 8px;
    }

    .track-handle {
      display: flex;
      inline-size: 32px;
      padding: 8px;
    }
  `,
})
export class SortableDefaultExampleComponent {
  public tracks = signal([
    { id: 1, title: 'Morning light' },
    { id: 2, title: 'Harbour' },
    { id: 3, title: 'Slow train' },
    { id: 4, title: 'Last call' },
  ]);

  public sort(event: SortableSortChangeEvent) {
    this.tracks.update((tracks) => moveItem(tracks, event));
  }
}
