/**
 * What every one of `places` draws by itself, as a node built like the first: a piece that one of them has not is left out, rows whose
 * number is up to the place count as one bare text, however many a place has. `columnsOf` pairs the children, `withRuns` turns such rows into one `run`.
 */
export const commonCoreOf = (places, { columnsOf, withRuns }) => {
  const childrenOf = (lists) =>
    columnsOf(lists.length > 1 ? withRuns(lists) : lists).flatMap((column) => {
      if (!column.every((node) => node && !node.when)) return [];

      return [column[0].kind === 'run' ? { kind: 'text' } : coreOf(column)];
    });
  const coreOf = (nodes) => {
    const [first] = nodes;
    if (first.kind === 'text' || first.component) return first;
    if (first.drawings) return first.drawings[0].node;
    if (first.branches)
      return {
        ...first,
        children: first.branches.flatMap((_, index) =>
          childrenOf(nodes.map(({ branches }) => branches?.[index]?.children ?? [])),
        ),
      };

    return { ...first, children: childrenOf(nodes.map(({ children }) => children ?? [])) };
  };

  return coreOf(places);
};

const isLiteral = (value) => value === undefined || value === null || typeof value !== 'object';

/** Whether several places pass the very same rows of fixed values: such rows are markup, no input. */
export const isFixedRows = (lists) =>
  lists.length > 1 &&
  lists.every(({ rows }) => rows?.every((row) => Object.values(row).every(isLiteral))) &&
  lists.every(({ rows }) => JSON.stringify(rows) === JSON.stringify(lists[0].rows));
