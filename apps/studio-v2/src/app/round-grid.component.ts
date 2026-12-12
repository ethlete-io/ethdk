import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  contentChild,
  Directive,
  inject,
  input,
  TemplateRef,
  ViewEncapsulation,
} from '@angular/core';

export type GridRow = { key: string; label: string };

/**
 * A column of the grid; `width` and `height` size its cells, null leaves a cell as large as its content. `host` names
 * the part a cell renders inside; `own` marks the column of a foundation's own board. A `check` column has no header
 * and its cells are drawn out of sight, only measured.
 */
export type GridColumn = {
  key: string;
  label: string;
  width: number | null;
  height?: number | null;
  host?: string | null;
  check?: boolean;
  own?: boolean;
};

export type GridCellContext = { $implicit: GridRow; column: GridColumn };

@Directive({ selector: 'ng-template[etGridRowHead]' })
export class GridRowHeadDirective {
  public template = inject<TemplateRef<{ $implicit: GridRow }>>(TemplateRef);

  public static ngTemplateContextGuard(_: GridRowHeadDirective, _context: unknown): _context is { $implicit: GridRow } {
    return true;
  }
}

@Directive({ selector: 'ng-template[etGridCell]' })
export class GridCellDirective {
  public template = inject<TemplateRef<GridCellContext>>(TemplateRef);

  public static ngTemplateContextGuard(_: GridCellDirective, _context: unknown): _context is GridCellContext {
    return true;
  }
}

/** Rows × columns with one header row; the projected `etGridRowHead` and `etGridCell` templates fill it. */
@Component({
  selector: 'et-round-grid',
  template: `
    <div [style.grid-template-columns]="template()" class="grid items-start gap-space-2" data-round-grid>
      <span></span>
      @for (column of shown(); track column.key) {
        <span [attr.data-grid-col]="column.key" class="px-space-3 font-ui-medium text-ui-xs text-et-surface-text">{{
          column.label
        }}</span>
      }
      @for (row of rows(); track row.key) {
        <div [attr.data-grid-row]="row.key" class="col-span-full grid grid-cols-subgrid items-start">
          <div class="@max-[760px]:col-span-full">
            <ng-container *ngTemplateOutlet="rowHead()?.template ?? null; context: { $implicit: row }" />
          </div>
          <span class="hidden @max-[760px]:block"></span>
          @for (column of columns(); track column.key) {
            <ng-container *ngTemplateOutlet="cell()?.template ?? null; context: { $implicit: row, column }" />
          }
        </div>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [NgTemplateOutlet],
})
export class RoundGridComponent {
  public rows = input.required<GridRow[]>();
  public columns = input.required<GridColumn[]>();

  protected rowHead = contentChild(GridRowHeadDirective);
  protected cell = contentChild(GridCellDirective);

  protected shown = computed(() => this.columns().filter(({ check }) => !check));

  protected template = computed(() => `max-content repeat(${Math.max(1, this.shown().length)}, max-content)`);
}
