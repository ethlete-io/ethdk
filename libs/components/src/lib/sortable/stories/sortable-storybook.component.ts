import { booleanAttribute, Component, input, signal, ViewEncapsulation } from '@angular/core';
import { ProvideColorDirective, ProvideSurfaceDirective } from '@ethlete/core';
import { ELLIPSIS_VERTICAL_ICON, ICON_IMPORTS, provideIcons } from '../../icon';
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
    <div
      [etProvideSurface]="surface()"
      class="text-et-surface-text bg-et-surface-background p-8 font-sans"
      etProvideColor="brand"
    >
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
            class="flex shrink-0 items-center gap-3 rounded-md border border-solid border-et-surface-border bg-et-surface-background px-3"
            etSortableItem
          >
            @if (handle()) {
              <span class="flex p-2" etSortableHandle><i class="size-4" etIcon="et-ellipsis-vertical"></i></span>
            }
            <span class="grow">{{ track.name }}</span>
            <button (click)="plays.set(plays() + 1)" type="button">Play</button>
          </li>
          @if (divider() && $index === 1) {
            <li class="shrink-0 py-1" data-testid="divider">Up next</li>
          }
        }
      </ul>
      <output>{{ lastSort() }}, {{ plays() }} plays</output>
      <div [style.height.px]="pageSpace()"></div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ICON_IMPORTS, ProvideColorDirective, ProvideSurfaceDirective, SORTABLE_IMPORTS],
  providers: [provideIcons(ELLIPSIS_VERTICAL_ICON)],
})
export class SortableStorybookComponent {
  public disabled = input(false);
  public handle = input(false);
  public divider = input(false);
  public surface = input('dark');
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
