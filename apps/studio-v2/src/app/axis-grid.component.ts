import { Component, computed, inject, Injector, input, model, resource, ViewEncapsulation } from '@angular/core';
import { FORM_FIELD_IMPORTS, SELECT_IMPORTS } from '@ethlete/components';
import { axisPickAfter, axisSelectsOf } from './axis-pick.mjs';
import { axisChoicesOf, axisGridOf, AxisPick, AxisWidth, defaultAxesOf } from './axis-rows.mjs';
import { DirectionCellComponent } from './direction-cell.component';
import { loadDirection } from './direction-themes';
import { GridCellDirective, GridRowHeadDirective, RoundGridComponent } from './round-grid.component';
import { scopeInteractionOf } from './scope-rows.mjs';
import { DirectionSummary, SketchScope } from './sketch.types';

/** A direction in a grid whose rows and columns are any input of the part or the theme, picked in two selects. */
@Component({
  selector: 'et-axis-grid',
  template: `
    <div class="flex flex-col gap-space-4" data-axis-grid>
      <div class="flex flex-wrap gap-space-3">
        @for (side of selects(); track side.key) {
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
      @if (loaded.error(); as error) {
        <p class="text-ui-sm text-et-surface-text-muted" data-axis-problem>{{ error }}</p>
      } @else if (!loaded.hasValue()) {
        <p class="text-ui-sm text-et-surface-text-muted" data-axis-loading>Lädt…</p>
      } @else if (grid().problem; as problem) {
        <p class="text-ui-sm text-et-surface-text-muted" data-axis-problem>{{ problem }}</p>
      } @else {
        @let summary = direction();
        @if (summary.description || summary.cost) {
          <div class="flex flex-col gap-space-1 text-ui-xs text-et-surface-text-muted">
            @if (summary.description; as description) {
              <p class="m-0" data-direction-description>{{ description }}</p>
            }
            @if (summary.cost; as cost) {
              <p class="m-0" data-direction-cost>Aufwand: {{ cost }}</p>
            }
          </div>
        }
        <et-round-grid [rows]="grid().rows" [columns]="grid().columns">
          <ng-template let-row etGridRowHead>
            <span class="p-space-3 font-ui-medium text-ui-xs text-et-surface-text" data-axis-row>{{ row.label }}</span>
          </ng-template>
          <ng-template let-row let-column="column" etGridCell>
            @let cell = cellOf(row.key, column.key);
            @if (cell) {
              <et-direction-cell
                [direction]="cellDirection()"
                [sketchKey]="sketchKey()"
                [fixedValues]="cell.fixedValues"
                [fixedTheme]="cell.fixedTheme"
                [frameWidth]="cell.fixedWidth"
                [attr.data-width]="cell.fixedWidthName"
                [fixedInteraction]="interaction()"
                class="[&_[data-direction-root]>:not(style)]:block [&_[data-direction-root]>:not(style)]:bg-[var(--et-surface-background-solid,var(--et-surface-background))] [&_[data-direction-root]>:not(style)]:p-space-3"
                headless
                fitToStage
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
  private parentInjector = inject(Injector);
  public direction = input.required<DirectionSummary>();
  public sketchKey = input.required<string>();
  /** The rebuild scope: its interaction for every cell, and each input whose value differs between its base forms. */
  public scope = input<SketchScope | null>(null);

  /** The product widths of a page work-out; two or more make the width an axis. */
  public widths = input<AxisWidth[]>([]);

  /** The picked axes; null starts with the width alone, else the first input as rows and the theme as columns. */
  public axes = model<AxisPick | null>(null);

  protected cellDirection = computed(() => ({ ...this.direction(), description: null, cost: null }));

  private source = computed(
    () => {
      const { entry, host, themes } = this.direction();

      return entry ? { entry, host: host ?? null, changedAt: 0, productThemes: themes } : undefined;
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );

  protected loaded = resource({
    params: () => this.source(),
    loader: ({ params }) => loadDirection(params, this.parentInjector),
  });

  protected interaction = computed(() => {
    const scope = this.scope();

    return scope ? scopeInteractionOf(scope) : null;
  });
  protected choices = computed(() => {
    const loaded = this.loaded.hasValue() ? this.loaded.value() : null;

    return axisChoicesOf(
      loaded?.switches ?? null,
      loaded?.themes ?? null,
      this.scope()?.forms.map(({ inputs }) => inputs),
      this.widths(),
    );
  });
  protected pick = computed<AxisPick | null>(() => this.axes() ?? defaultAxesOf(this.choices()));
  protected selects = computed(() => axisSelectsOf(this.pick()));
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

    this.axes.set(axisPickAfter(pick, side, value));
  }
}
