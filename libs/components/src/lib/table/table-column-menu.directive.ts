import { afterNextRender, computed, Directive, inject, Injector, input } from '@angular/core';
import {
  injectTableFeatureHost,
  TableColumnMeta,
  TableFeatureConfig,
  tableFeatureConfig,
} from './headless/table-features';
import { TableColumnMenuTriggerComponent } from './table-column-menu-trigger.component';
import { TableColumnPin } from './table.types';
import { TABLE_COLUMN_MENU_TOKEN } from './table-feature.tokens';

/** Options for {@link TableColumnMenuDirective}. */
export type TableColumnMenuConfig = TableFeatureConfig & {
  /** Offer "Autosize this column" / "Autosize all columns". @default true */
  autosize?: boolean;
  /** Offer "Reset width" when the column has been resized. @default true */
  resetWidth?: boolean;
  /** Offer "Hide column". The last visible column can never be hidden. @default true */
  hideColumn?: boolean;
  /** Offer "Pin to start" / "Pin to end" / "Unpin" while `etTableStickyColumns` is on the table. @default true */
  pinColumn?: boolean;
};

/**
 * Opt-in per-column menu for `et-table`: a `⋮` in every header cell opening the column's actions -
 * sort ascending / descending / clear, reset a resized width, hide the column, and pin it to an edge
 * when `etTableStickyColumns` is on the table.
 *
 * It carries the menu system, so it is a separate feature: a table without it never pulls that in.
 * (If you also use `etTableFilters`, the two share that cost.)
 *
 * @example
 * <et-table [data]="rows()" [columns]="COLUMNS" etTableColumnMenu />
 *
 * <!-- with options -->
 * <et-table [etTableColumnMenu]="{ hideColumn: false }" … />
 */
@Directive({
  selector: '[etTableColumnMenu]',
  exportAs: 'etTableColumnMenu',
  providers: [{ provide: TABLE_COLUMN_MENU_TOKEN, useExisting: TableColumnMenuDirective }],
})
export class TableColumnMenuDirective {
  public table = injectTableFeatureHost('etTableColumnMenu');
  private injector = inject(Injector);

  /** See {@link TableColumnMenuConfig}. */
  public config = input({} as TableColumnMenuConfig, {
    alias: 'etTableColumnMenu',
    transform: tableFeatureConfig<TableColumnMenuConfig>,
  });

  private triggers = new Map<string, HTMLElement>();

  constructor() {
    // After the filter trigger (order 0) and before the resize grip (order 10), so the header reads
    // label → filter → menu with the grip still pinned to the very edge.
    this.table.registerHeaderAdornment({
      component: TableColumnMenuTriggerComponent,
      injector: this.injector,
      order: 5,
      enabled: computed(() => this.config().enabled ?? true),
    });
  }

  /** Whether the column is sorted, and which way - the menu offers "clear sort" only while it is. */
  public directionOf(column: TableColumnMeta) {
    return this.table.sortDirection(column.key);
  }

  public sortAscending(column: TableColumnMeta) {
    this.table.setSort(column.key, 'asc');
  }

  public sortDescending(column: TableColumnMeta) {
    this.table.setSort(column.key, 'desc');
  }

  public clearSort(column: TableColumnMeta) {
    this.table.setSort(column.key, null);
  }

  public canAutosize() {
    return this.config().autosize ?? true;
  }

  public autosize(column: TableColumnMeta) {
    this.table.autosizeColumns([column.key]);
  }

  public autosizeAll() {
    this.table.autosizeColumns(this.table.visibleColumnsMeta().map((column) => column.key));
  }

  /** Only worth offering once the user has actually resized the column. */
  public canResetWidth(column: TableColumnMeta) {
    return (this.config().resetWidth ?? true) && this.table.hasColumnWidthOverride(column.key);
  }

  public resetWidth(column: TableColumnMeta) {
    this.table.resetColumnWidth(column.key);
  }

  /**
   * Hiding the last visible column would leave a table with no header to un-hide it from - a
   * table-wide condition, so it takes no column.
   */
  public canHide() {
    return (this.config().hideColumn ?? true) && this.table.visibleColumnsMeta().length > 1;
  }

  public hide(column: TableColumnMeta) {
    const columns = this.table.visibleColumnsMeta();
    const index = columns.findIndex((candidate) => candidate.key === column.key);
    const neighbours = [...columns.slice(index + 1), ...columns.slice(0, index).reverse()];

    this.restoreLostFocus(neighbours.find((candidate) => !candidate.disabled)?.key);
    this.table.setSort(column.key, null);
    if (this.table.filterValuesFor(column.key).length) this.table.setFilterValues(column.key, []);
    this.table.setColumnVisible(column.key, false);
  }

  public canPin() {
    return (this.config().pinColumn ?? true) && this.table.canPinColumns();
  }

  public pinOf(column: TableColumnMeta) {
    return this.table.columnPin(column.key);
  }

  public pin(column: TableColumnMeta, side: TableColumnPin | null) {
    this.restoreLostFocus(column.key);
    this.table.pinColumn(column.key, side);
  }

  /** @internal */
  public registerTrigger(key: string, element: HTMLElement) {
    this.triggers.set(key, element);

    return () => {
      if (this.triggers.get(key) === element) this.triggers.delete(key);
    };
  }

  private restoreLostFocus(key: string | undefined) {
    if (key === undefined) return;

    afterNextRender(
      {
        read: () => {
          const { activeElement, body } = this.table.element.ownerDocument;

          if (!activeElement || activeElement === body) this.triggers.get(key)?.focus({ preventScroll: true });
        },
      },
      { injector: this.injector },
    );
  }
}
