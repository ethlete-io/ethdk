export type SortableSortChangeEvent = {
  /** Where the item was, counted among the `[etSortableItem]` elements of the list. */
  previousIndex: number;
  /** Where the item was dropped. */
  currentIndex: number;
};
