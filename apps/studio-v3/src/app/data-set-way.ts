// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { UsedRow } from './component-tree';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ProductDataSet } from './studio-bridge';

type SetUses = Pick<ProductDataSet, 'id' | 'name' | 'uses'>;

type SetRow = { value: string; set?: string; children: readonly SetRow[] };

/** The one data set all of `entries` come from. */
export const sharedSetOf = (entries: readonly { set?: string }[]) => {
  const [first] = entries;

  return first?.set && entries.every(({ set }) => set === first.set) ? first.set : undefined;
};

/** The data set whose entries stand among `rows` without a row for the repeat; undefined when there are several. */
export const looseSetOf = (rows: readonly { entryOf?: string }[]) => {
  const sets = new Set(rows.flatMap(({ entryOf }) => (entryOf ? [entryOf] : [])));

  return sets.size === 1 ? [...sets][0] : undefined;
};

/** The data sets page `pageId` reads, by the tree value of the row in `rows` or below that stands for their repeat. */
export const setsOfRows = (
  rows: readonly SetRow[],
  { dataSets, pageId }: { dataSets: readonly SetUses[]; pageId: string },
) => {
  const read = new Map(
    dataSets.filter(({ uses }) => uses.some((use) => use.pageId === pageId)).map(({ id, name }) => [id, { id, name }]),
  );
  const named = (row: SetRow): [string, { id: string; name: string }][] => {
    const set = row.set === undefined ? undefined : read.get(row.set);

    return [...(set ? [[row.value, set] as [string, typeof set]] : []), ...row.children.flatMap(named)];
  };

  return new Map<unknown, { id: string; name: string }>(rows.flatMap(named));
};

/** The places of data set `id` as rows of „Verwendet“. */
export const usedRowsOfSet = (dataSets: readonly SetUses[], id: string): UsedRow[] =>
  (dataSets.find((set) => set.id === id)?.uses ?? []).map(({ pageId, pageName, sectionId, section }) => ({
    pageId,
    section: section ? sectionId : '',
    pageName,
    sectionName: section,
    count: null,
    places: [],
  }));
