import { booleanAttribute, Component, input, signal, ViewEncapsulation } from '@angular/core';
import { moveItem, SortableSortChangeEvent } from '../headless';
import { SORTABLE_IMPORTS } from '../sortable.imports';

const TRACKS = [
  { name: 'Alpha', height: 48 },
  { name: 'Bravo', height: 96 },
  { name: 'Charlie', height: 48 },
  { name: 'Delta', height: 140 },
  { name: 'Echo', height: 48 },
  { name: 'Foxtrot', height: 72 },
  { name: 'Golf', height: 48 },
  { name: 'Hotel', height: 48 },
];

@Component({
  selector: 'et-sb-sortable',
  template: `
    <div class="p-8 font-sans">
      <ul
        [sortableDisabled]="disabled()"
        [style.height.px]="scrollBox() ? 320 : null"
        [style.overflow-y]="scrollBox() ? 'auto' : null"
        (sortChange)="sort($event)"
        class="m-0 flex list-none flex-col gap-2 p-0"
        style="width: 320px"
        etSortableList
      >
        @for (track of tracks(); track track.name) {
          <li
            [style.min-height.px]="track.height"
            [sortableLabel]="track.name"
            class="flex shrink-0 cursor-grab items-center gap-3 rounded-md border border-solid bg-white px-3 text-black"
            etSortableItem
          >
            @if (handle()) {
              <span class="px-2" etSortableHandle>::</span>
            }
            <span class="grow">{{ track.name }}</span>
            <button (click)="plays.set(plays() + 1)" type="button">Play</button>
          </li>
          @if ($index === 1) {
            <li class="shrink-0 py-1" data-testid="divider">Up next</li>
          }
        }
      </ul>
      <output>{{ lastSort() }}, {{ plays() }} plays</output>
      <div [style.height.px]="pageSpace()"></div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SORTABLE_IMPORTS],
})
export class SortableStorybookComponent {
  public disabled = input(false);
  public handle = input(false);
  public scrollBox = input(false, { transform: booleanAttribute });
  public pageSpace = input(0);

  protected tracks = signal(TRACKS);
  protected plays = signal(0);
  protected lastSort = signal('unsorted');

  protected sort(event: SortableSortChangeEvent) {
    this.tracks.update((tracks) => moveItem(tracks, event));
    this.lastSort.set(`${event.previousIndex} to ${event.currentIndex}`);
  }
}
