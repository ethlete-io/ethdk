import { defineLabels, toInjectFn, toProvideFn, toToken } from '@ethlete/core';

/** The item an announcement is about: its name, and its place in the list, counted from 1. */
export type SortableLabelContext = { name: string; position: number; count: number };

/** Every string a sortable list announces. It renders no visible text of its own. */
export type SortableLabels = {
  /** The name of an item that sets no `sortableLabel`. */
  item: string;
  /** What a screen reader calls an item that is sorted without a handle. */
  itemRole: string;
  /** Accessible label for a handle. */
  handle: (name: string) => string;
  /** Description of the keys, on the handle or on an item without one. */
  keys: string;
  /** Announced when an item was lifted. */
  lifted: (context: SortableLabelContext) => string;
  /** Announced each time the lifted item changes its place. */
  moved: (context: SortableLabelContext) => string;
  /** Announced when the item was dropped. */
  dropped: (context: SortableLabelContext) => string;
  /** Announced when sorting was canceled and the item went back. */
  canceled: (context: SortableLabelContext) => string;
  /** Announced when the lifted item left the list. */
  removed: (name: string) => string;
};

/** The built-in English labels. */
export const DEFAULT_SORTABLE_LABELS: SortableLabels = {
  item: 'Item',
  itemRole: 'sortable item',
  handle: (name) => `Move ${name}`,
  keys: 'Press Space or Enter to lift, the up and down arrow keys to move, Space or Enter again to drop, Escape to cancel.',
  lifted: ({ name, position, count }) => `${name} lifted, position ${position} of ${count}`,
  moved: ({ name, position, count }) => `${name} moved to position ${position} of ${count}`,
  dropped: ({ name, position, count }) => `${name} dropped at position ${position} of ${count}`,
  canceled: ({ name, position, count }) => `Sorting canceled, ${name} is back at position ${position} of ${count}`,
  removed: (name) => `Sorting canceled, ${name} is no longer in the list`,
};

/** The built-in German labels, used when the current locale is a German one. */
export const GERMAN_SORTABLE_LABELS: SortableLabels = {
  item: 'Element',
  itemRole: 'sortierbares Element',
  handle: (name) => `${name} verschieben`,
  keys: 'Leertaste oder Eingabetaste zum Anheben, Pfeiltasten nach oben und unten zum Verschieben, erneut Leertaste oder Eingabetaste zum Ablegen, Escape zum Abbrechen.',
  lifted: ({ name, position, count }) => `${name} angehoben, Position ${position} von ${count}`,
  moved: ({ name, position, count }) => `${name} auf Position ${position} von ${count} verschoben`,
  dropped: ({ name, position, count }) => `${name} auf Position ${position} von ${count} abgelegt`,
  canceled: ({ name, position, count }) =>
    `Sortieren abgebrochen, ${name} ist wieder auf Position ${position} von ${count}`,
  removed: (name) => `Sortieren abgebrochen, ${name} ist nicht mehr in der Liste`,
};

/** The label set for a locale. Anything other than English and German needs {@link provideSortableLabels}. */
export const sortableLabelsForLocale = (locale: string): SortableLabels =>
  locale.toLowerCase().startsWith('de') ? GERMAN_SORTABLE_LABELS : DEFAULT_SORTABLE_LABELS;

const SORTABLE_LABELS_DEF = /* @__PURE__ */ defineLabels<SortableLabels>('SORTABLE_LABELS', sortableLabelsForLocale);

/**
 * Localize a sortable list's strings for everything below this injector. Partial - whatever you leave out
 * keeps its {@link DEFAULT_SORTABLE_LABELS} value.
 *
 * @example
 * provideSortableLabels({ dropped: ({ name, position }) => `${name} is now number ${position}` });
 */
export const provideSortableLabels = /* @__PURE__ */ toProvideFn(SORTABLE_LABELS_DEF);
export const injectSortableLabels = /* @__PURE__ */ toInjectFn(SORTABLE_LABELS_DEF);
export const SORTABLE_LABELS = /* @__PURE__ */ toToken(SORTABLE_LABELS_DEF);
