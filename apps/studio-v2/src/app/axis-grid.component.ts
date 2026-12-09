import { Component, computed, input, model, ViewEncapsulation } from '@angular/core';
import { FORM_FIELD_IMPORTS, SELECT_IMPORTS } from '@ethlete/components';
import { axisChoicesOf, axisGridOf, AxisPick } from './axis-rows.mjs';
import { DirectionCellComponent } from './direction-cell.component';
import { DirectionSwitches } from './direction-switches';
import { DirectionThemes } from './direction-themes';
import { GridCellDirective, GridRowHeadDirective, RoundGridComponent } from './round-grid.component';
import { DirectionSummary } from './sketch.types';

/** A direction in a grid whose rows and columns are any input of the part or the theme, picked in two selects. */
@Component({
  selector: 'et-axis-grid',
  template: `
    <div class="flex flex-col gap-space-4" data-axis-grid>
      <div class="flex flex-wrap gap-space-3">
        @for (side of SIDES; track side.key) {
          <div class="w-60">
            <et-form-field size="sm">
              <et-select
                [value]="pick()?.[side.key] ?? null"
                [aria-label]="side.label"
                [attr.data-axis-select]="side.key"
                (valueChange)="choose(side.key, $event)"
              >
                @for (choice of choices(); track choice.key) {
                  <et-select-option [value]="choice.key" [label]="choice.label">{{ choice.label }}</et-select-option>
                }
              </et-select>
            </et-form-field>
          </div>
        }
      </div>
      @if (grid().problem; as problem) {
        <p class="text-ui-sm text-et-surface-text-muted" data-axis-problem>{{ problem }}</p>
      } @else {
        <et-round-grid [rows]="grid().rows" [columns]="grid().columns">
          <ng-template let-row etGridRowHead>
            <span class="p-space-3 font-ui-medium text-ui-xs text-et-surface-text">{{ row.label }}</span>
          </ng-template>
          <ng-template let-row let-column="column" etGridCell>
            @let cell = cellOf(row.key, column.key);
            @if (cell) {
              <et-direction-cell
                [direction]="direction()"
                [sketchKey]="sketchKey()"
                [fixedValues]="cell.fixedValues"
                [fixedTheme]="cell.fixedTheme"
                [fixedInteraction]="interaction()"
                headless
              />
            }
          </ng-template>
        </et-round-grid>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    FORM_FIELD_IMPORTS,
    SELECT_IMPORTS,
    RoundGridComponent,
    GridRowHeadDirective,
    GridCellDirective,
    DirectionCellComponent,
  ],
})
export class AxisGridComponent {
  public direction = input.required<DirectionSummary>();
  public sketchKey = input.required<string>();
  public switches = input<DirectionSwitches | null>(null);
  public themes = input<DirectionThemes | null>(null);
  public interaction = input<string | null>(null);
  /** The picked axes; null starts with the first two choices. */
  public axes = model<AxisPick | null>(null);

  protected readonly SIDES = [
    { key: 'rows', label: 'Zeilen' },
    { key: 'columns', label: 'Spalten' },
  ] as const;

  protected choices = computed(() => axisChoicesOf(this.switches(), this.themes()));
  protected pick = computed<AxisPick | null>(() => {
    const [first, second] = this.choices();

    return this.axes() ?? (first && second ? { rows: first.key, columns: second.key } : null);
  });
  protected grid = computed(() => {
    const pick = this.pick();

    return pick
      ? axisGridOf(this.choices(), pick)
      : { rows: [], columns: [], cells: [], problem: 'Der Teil hat zu wenige Achsen für ein Raster.' };
  });
  private cells = computed(
    () => new Map(this.grid().cells.map((cell) => [`${cell.row.key}|${cell.column.key}`, cell] as const)),
  );

  protected cellOf(rowKey: string, columnKey: string) {
    return this.cells().get(`${rowKey}|${columnKey}`) ?? null;
  }

  protected choose(side: keyof AxisPick, value: unknown) {
    const pick = this.pick();

    if (typeof value !== 'string' || !pick) return;

    this.axes.set({ ...pick, [side]: value });
  }
}
