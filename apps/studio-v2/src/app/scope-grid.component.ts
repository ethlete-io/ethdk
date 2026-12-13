import { Component, computed, input, output, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { DirectionCellComponent } from './direction-cell.component';
import { cellDirectionOf } from './grid-head-hints.mjs';
import { withCounts } from './layout-hint.mjs';
import { scopeRowsOf } from './scope-rows.mjs';
import { DirectionSummary, SketchScope } from './sketch.types';

/** Every base form of a scoped round as a row, its directions as columns, each cell at the scope's state in its form's theme. */
@Component({
  selector: 'et-scope-grid',
  template: `
    <div [style.grid-template-columns]="template()" class="grid items-start gap-space-2" data-scope-grid>
      <span></span>
      @for (direction of directions(); track direction.key) {
        <div [attr.data-grid-col]="direction.key" class="flex max-w-64 flex-col gap-space-1 px-space-3">
          <div class="flex items-center gap-space-2">
            <span class="font-ui-medium text-ui-xs text-et-surface-text">Richtung {{ direction.key }}</span>
            @if (picked() === direction.key) {
              <span class="text-ui-xs text-et-surface-text-muted" data-picked>gewählt</span>
            } @else if (pickable() && direction.entry) {
              <button
                (click)="choose.emit(direction.key)"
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
          @if (direction.description; as description) {
            <p class="m-0 text-ui-xs text-et-surface-text-muted" data-direction-description>{{ description }}</p>
          }
          @if (direction.cost; as cost) {
            <p class="m-0 text-ui-xs text-et-surface-text-muted" data-direction-cost>Aufwand: {{ cost }}</p>
          }
          @for (hint of headHints().get(direction.key); track hint) {
            <p class="m-0 text-ui-xs text-et-surface-text-muted" data-direction-ready-hint>{{ hint }}</p>
          }
        </div>
      }
      @for (row of rows(); track row.key) {
        <div [attr.data-scope-form]="row.key" class="col-span-full grid grid-cols-subgrid items-start">
          <span class="p-space-3 font-ui-medium text-ui-xs text-et-surface-text">{{ row.label }}</span>
          @for (direction of cellDirections(); track direction.key) {
            <et-direction-cell
              [direction]="direction"
              [sketchKey]="sketchKey()"
              [fixedValues]="row.inputs"
              [fixedInteraction]="row.interaction"
              [fixedTheme]="row.theme"
              [picked]="picked() === direction.key"
              headless
            />
          }
        </div>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, DirectionCellComponent],
})
export class ScopeGridComponent {
  public scope = input.required<SketchScope>();
  public directions = input.required<DirectionSummary[]>();
  public sketchKey = input.required<string>();
  public picked = input<string | null>(null);
  public pickable = input(false);
  public choose = output<string>();

  protected cellDirections = computed(() => this.directions().map((direction) => cellDirectionOf(direction)));
  protected headHints = computed(
    () =>
      new Map(this.directions().map((direction) => [direction.key, withCounts(direction.readyHints ?? [])] as const)),
  );
  protected rows = computed(() => scopeRowsOf(this.scope()));
  protected template = computed(() => `max-content repeat(${Math.max(1, this.directions().length)}, max-content)`);
}
