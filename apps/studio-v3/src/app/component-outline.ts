import { OutlineRow } from './page-outline';

const holds = (above: readonly number[], path: readonly number[]) => above.every((step, index) => path[index] === step);

/** The innermost row of an open component that lists the element at `path`, or what holds it. */
export const elementRowAt = (rows: readonly OutlineRow[], path: readonly number[]): OutlineRow | null =>
  rows.reduce<OutlineRow | null>((best, row) => {
    const own = row.path && holds(row.path, path) ? row : null;
    const found = elementRowAt(row.children, path) ?? own;

    return found && (!best || (found.path?.length ?? 0) >= (best.path?.length ?? 0)) ? found : best;
  }, null);

/** The element a row marks; a repeat has none of its own and marks its first entry. */
export const markedPathOf = (row: OutlineRow | null): readonly number[] | null =>
  row ? (row.path ?? markedPathOf(row.children[0] ?? null)) : null;
