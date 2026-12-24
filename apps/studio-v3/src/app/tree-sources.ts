type TreeGroup = Readonly<{ id: string; key: string; value: string | null; source: object }>;

export const sameTreeGroups = (a: readonly TreeGroup[], b: readonly TreeGroup[]) =>
  a.length === b.length &&
  a.every(({ id, key, value }, index) => id === b[index]?.id && key === b[index].key && value === b[index].value);

/** Hands a group its earlier source back while its rows are the same: a tree with a new source drops its rows and the focus on them. */
export const treeSourceKeeper = () => {
  const kept = new Map<string, Readonly<{ key: string; source: unknown }>>();

  return <T extends TreeGroup>(group: T): T => {
    const before = kept.get(group.id);
    if (before?.key === group.key) return { ...group, source: before.source as T['source'] };
    kept.set(group.id, group);

    return group;
  };
};
