import { defineLabels, LabelsSource, toInjectFn, toProvideFn, toToken } from '@ethlete/core';

/**
 * Every string the table and its features render or announce themselves. Defaults are English
 * ({@link DEFAULT_TABLE_LABELS}); override them app-wide with {@link provideTableLabels} or per table
 * via `et-table`'s `labels` input.
 *
 * The functions take the column's own header text (its `key` when it has no header), so a translation
 * decides the word order rather than having it baked into a concatenation.
 *
 * Anything a consumer would rather build than translate has a template or slot instead - the empty and
 * error states ({@link TableComponent.emptyTemplate}, `[etTableEmpty]`, `[etTableError]`) and filter
 * option content. These are the strings that are left.
 */
export type TableLabels = {
  /** Body text when there are no rows and no empty template/slot is given. */
  empty: string;
  /** Body text when `error` is set and no error template/slot is given. */
  error: string;

  /** Accessible label for a row's expander while the row is collapsed. */
  expandRow: string;
  /** Accessible label for a row's expander while the row is expanded. */
  collapseRow: string;
  /** Visually hidden heading of the expander column. */
  rowDetailColumn: string;

  /**
   * Accessible name for a sortable column's header button. It announces what the *next* activation
   * does, so it takes the direction that click would apply - `null` meaning "clear the sort".
   */
  sortAction: (header: string, next: 'asc' | 'desc' | null) => string;
  /** Accessible description of a sorted column's place in a multi-column sort, 1-based. */
  sortPriority: (priority: number, count: number) => string;

  /** Accessible label for a column's filter trigger. */
  filterColumn: (header: string) => string;
  /** Placeholder for a filter menu's search field (`filterSearch` columns). */
  filterSearch: string;
  /** Shown in a filter menu that has no options to offer. */
  filterEmpty: string;
  /** The "fetch the next page of options" button in an async filter menu. */
  filterLoadMore: string;

  /** Accessible label for a column's `⋮` menu trigger. */
  columnMenu: (header: string) => string;
  /** Column-menu entry: sort this column ascending. */
  sortAscending: string;
  /** Column-menu entry: sort this column descending. */
  sortDescending: string;
  /** Column-menu entry: remove this column's sort. */
  clearSort: string;
  /** Column-menu entry: fit this column to its content. */
  autosizeColumn: string;
  /** Column-menu entry: fit every column to its content. */
  autosizeAllColumns: string;
  /** Column-menu entry: drop a resized column's width override. */
  resetWidth: string;
  /** Accessible name for a column's resize grip. */
  resizeColumn: (header: string) => string;
  /** Column-menu entry: hide this column. */
  hideColumn: string;
  /** Column-menu entry: pin this column to the inline-start edge. */
  pinColumnStart: string;
  /** Column-menu entry: pin this column to the inline-end edge. */
  pinColumnEnd: string;
  /** Column-menu entry: let this pinned column scroll again. */
  unpinColumn: string;

  /** The column chooser's trigger. */
  columns: string;
  /** The column chooser's "make every column visible again" entry. */
  showAllColumns: string;

  /** Accessible label for the header's select-all checkbox. */
  selectAllRows: string;
  /** Accessible label for a row's selection checkbox. */
  selectRow: string;
};

/** The built-in English labels. */
export const DEFAULT_TABLE_LABELS: TableLabels = {
  empty: 'No data',
  error: 'Could not load data',

  expandRow: 'Expand row',
  collapseRow: 'Collapse row',
  rowDetailColumn: 'Details',

  sortAction: (header, next) => {
    if (next === 'asc') return `Sort ${header} ascending`;
    if (next === 'desc') return `Sort ${header} descending`;

    return `Clear sort on ${header}`;
  },
  sortPriority: (priority, count) => `Sort priority ${priority} of ${count}`,

  filterColumn: (header) => `Filter ${header}`,
  filterSearch: 'Search…',
  filterEmpty: 'No options',
  filterLoadMore: 'Load more',

  columnMenu: (header) => `Column options for ${header}`,
  sortAscending: 'Sort ascending',
  sortDescending: 'Sort descending',
  clearSort: 'Clear sort',
  autosizeColumn: 'Autosize this column',
  autosizeAllColumns: 'Autosize all columns',
  resetWidth: 'Reset width',
  resizeColumn: (header) => `Resize ${header}`,
  hideColumn: 'Hide column',
  pinColumnStart: 'Pin to start',
  pinColumnEnd: 'Pin to end',
  unpinColumn: 'Unpin',

  columns: 'Columns',
  showAllColumns: 'Show all columns',

  selectAllRows: 'Select all rows',
  selectRow: 'Select row',
};

/**
 * A label set, or a function building one for the **active locale**. See {@link LabelsSource}.
 *
 * @deprecated Use {@link LabelsSource}`<`{@link TableLabels}`>` - the shape is shared by every domain
 * in this library now.
 */
export type TableLabelsSource = LabelsSource<TableLabels>;

/** The built-in German labels, used when the current locale is a German one. */
export const GERMAN_TABLE_LABELS: TableLabels = {
  empty: 'Keine Daten',
  error: 'Daten konnten nicht geladen werden',
  expandRow: 'Zeile aufklappen',
  collapseRow: 'Zeile zuklappen',
  rowDetailColumn: 'Details',
  sortAction: (header, next) => {
    if (next === 'asc') return `${header} aufsteigend sortieren`;
    if (next === 'desc') return `${header} absteigend sortieren`;
    return `Sortierung von ${header} aufheben`;
  },
  sortPriority: (priority, count) => `Sortierpriorität ${priority} von ${count}`,
  filterColumn: (header) => `${header} filtern`,
  filterSearch: 'Suchen…',
  filterEmpty: 'Keine Optionen',
  filterLoadMore: 'Mehr laden',
  columnMenu: (header) => `Spaltenoptionen für ${header}`,
  sortAscending: 'Aufsteigend sortieren',
  sortDescending: 'Absteigend sortieren',
  clearSort: 'Sortierung aufheben',
  autosizeColumn: 'Spaltenbreite automatisch anpassen',
  autosizeAllColumns: 'Alle Spaltenbreiten automatisch anpassen',
  resetWidth: 'Breite zurücksetzen',
  resizeColumn: (header) => `Größe von ${header} ändern`,
  hideColumn: 'Spalte ausblenden',
  pinColumnStart: 'Am Anfang fixieren',
  pinColumnEnd: 'Am Ende fixieren',
  unpinColumn: 'Fixierung lösen',
  columns: 'Spalten',
  showAllColumns: 'Alle Spalten anzeigen',
  selectAllRows: 'Alle Zeilen auswählen',
  selectRow: 'Zeile auswählen',
};

/** The label set for a locale. Anything other than English and German needs {@link provideTableLabels}. */
export const tableLabelsForLocale = (locale: string): TableLabels =>
  locale.toLowerCase().startsWith('de') ? GERMAN_TABLE_LABELS : DEFAULT_TABLE_LABELS;

const TABLE_LABELS_DEF = /* @__PURE__ */ defineLabels<TableLabels>('TABLE_LABELS', tableLabelsForLocale);

/**
 * Localize the table's strings for everything below this injector, and read the set in effect here as
 * a signal: the defaults with the provided set (or the set its factory builds for the current locale)
 * layered on top. Partial - whatever you leave out keeps its {@link DEFAULT_TABLE_LABELS} value. See
 * {@link defineLabels} for the shape, which every domain in this library shares.
 *
 * @example
 * // fixed wording
 * provideTableLabels({
 *   empty: 'Keine Daten',
 *   filterSearch: 'Suchen…',
 *   sortAction: (header, next) =>
 *     next === null ? `Sortierung nach ${header} aufheben` : `${header} ${next === 'asc' ? 'aufsteigend' : 'absteigend'} sortieren`,
 * });
 *
 * @example
 * // driven by the app's i18n, re-resolved when `provideLocale()`'s locale changes
 * provideTableLabels((locale) => ({
 *   empty: translate('table.empty', locale),
 *   sortAction: (header, next) => translate(`table.sort.${next ?? 'clear'}`, locale, { header }),
 * }));
 */
export const provideTableLabels = /* @__PURE__ */ toProvideFn(TABLE_LABELS_DEF);
export const injectTableLabels = /* @__PURE__ */ toInjectFn(TABLE_LABELS_DEF);
export const TABLE_LABELS = /* @__PURE__ */ toToken(TABLE_LABELS_DEF);
