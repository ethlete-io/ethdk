import { Component, computed, input, output, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { DirectionCellComponent, DirectionNote } from '../direction-cell.component';
import { NoteBoxComponent } from '../notes/note-box.component';
import { DirectionSummary, NoteSummary } from '../sketch.types';

/**
 * One row per direction of a round, one column per merged user, each cell the user with that direction inside it;
 * with `alone`, a last column shows the part on its own.
 */
@Component({
  selector: 'et-user-round-grid',
  template: `
    <div [style.grid-template-columns]="columns()" class="grid items-start gap-space-2" data-user-round>
      @for (row of rows(); track row.key) {
        <div [attr.data-user-row]="row.key" class="col-span-full grid grid-cols-subgrid items-start">
          <div class="flex flex-col gap-space-2 p-space-3">
            <div class="flex items-center gap-space-2">
              <h3
                class="m-0 rounded-full px-space-2 py-0.5 font-ui-medium text-ui-xs text-et-surface-text shadow-[0_0_0_1px_var(--et-surface-border)]"
              >
                <span class="block cap-trim">Richtung {{ row.key }}</span>
              </h3>
              @if (picked() === row.key) {
                <span class="text-ui-xs text-et-surface-text-muted" data-picked>gewählt</span>
              } @else if (pickable() && row.direction.entry) {
                <button
                  (click)="choose.emit(row.key)"
                  et-button
                  type="button"
                  size="sm"
                  variant="outline"
                  color="surface"
                >
                  Auswählen
                </button>
              }
            </div>
            @if (row.direction.description; as description) {
              <p class="m-0 text-ui-xs text-et-surface-text-muted" data-direction-description>{{ description }}</p>
            }
            @if (row.direction.cost; as cost) {
              <p class="m-0 text-ui-xs text-et-surface-text-muted" data-direction-cost>Aufwand: {{ cost }}</p>
            }
            @if (row.direction.entry) {
              <et-note-box
                [notes]="row.notes"
                (save)="note.emit({ key: row.key, note: { text: $event, point: null } })"
                label="Notiz zur Richtung"
              />
            }
          </div>
          @for (cell of row.cells; track cell.part) {
            <et-direction-cell
              [direction]="cell.direction"
              [sketchKey]="sketchKey()"
              [label]="cell.part"
              [picked]="picked() === row.key"
            />
          }
          @if (alone()) {
            <et-direction-cell
              [direction]="row.alone"
              [sketchKey]="sketchKey()"
              [piece]="row.direction.piece ?? null"
              data-part-alone
              everyInstance
              label="allein"
            />
          }
        </div>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, DirectionCellComponent, NoteBoxComponent],
})
export class UserRoundGridComponent {
  public directions = input.required<DirectionSummary[]>();
  public sketchKey = input.required<string>();
  public notes = input<NoteSummary[]>([]);
  public picked = input<string | null>(null);
  public pickable = input(false);
  public alone = input(false);
  public choose = output<string>();
  public note = output<{ key: string; note: DirectionNote }>();

  protected rows = computed(() =>
    this.directions().map((direction) => ({
      key: direction.key,
      direction,
      notes: this.notes().filter((note) => note.direction === direction.key),
      alone: { ...direction, description: null, cost: null },
      cells: (direction.users ?? []).map(({ part, host }) => ({
        part,
        direction: { ...direction, host, description: null, cost: null },
      })),
    })),
  );

  protected columns = computed(
    () =>
      `max-content repeat(${Math.max(1, ...this.rows().map((row) => row.cells.length)) + (this.alone() ? 1 : 0)}, max-content)`,
  );
}
