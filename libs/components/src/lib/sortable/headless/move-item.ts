import { SortableSortChangeEvent } from './sortable.types';

/** A copy of `list` with the item at `previousIndex` moved to `currentIndex`. Pass it a `sortChange` event as it is. */
export const moveItem = <T>(list: readonly T[], { previousIndex, currentIndex }: SortableSortChangeEvent): T[] => {
  if (previousIndex < 0 || previousIndex >= list.length) return [...list];

  const rest = list.filter((_, index) => index !== previousIndex);
  const at = Math.min(Math.max(currentIndex, 0), rest.length);

  return [...rest.slice(0, at), ...list.slice(previousIndex, previousIndex + 1), ...rest.slice(at)];
};
