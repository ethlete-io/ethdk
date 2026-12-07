import { SKETCH_CURRENT, SketchRow } from './sketches-sample';

/** From this many states with the same change on, a sketch lists the change once and folds the other states. */
export const MIN_REPEATED_STATES = 4;

/** The change every variant row makes to `state`, as one comparable key; `null` while no variant has a measured change. */
export const changeKeyOf = (rows: readonly SketchRow[], state: string) => {
  const changes = rows
    .filter((row) => row.key !== SKETCH_CURRENT)
    .map((row) => row.shots.find((shot) => shot.state === state)?.change ?? null);

  return changes.some((change) => change !== null) ? JSON.stringify(changes) : null;
};

/**
 * The rows with each group of at least `MIN_REPEATED_STATES` states that change the same pixels in the same place
 * reduced to its first state. That state's shots name the folded states in `repeats`.
 */
export const foldRepeatedChangesOf = (rows: readonly SketchRow[]): SketchRow[] => {
  const states = [...new Set(rows.flatMap((row) => row.shots.map((shot) => shot.state)))];
  const groups = new Map<string, string[]>();

  for (const state of states) {
    const key = changeKeyOf(rows, state);

    if (key !== null) groups.set(key, [...(groups.get(key) ?? []), state]);
  }

  const repeats = new Map<string, string[]>();
  const hidden = new Set<string>();

  for (const [first, ...others] of groups.values()) {
    if (first === undefined || others.length + 1 < MIN_REPEATED_STATES) continue;

    repeats.set(first, others);
    others.forEach((state) => hidden.add(state));
  }

  if (repeats.size === 0) return [...rows];

  return rows.map((row) => ({
    ...row,
    shots: row.shots
      .filter((shot) => !hidden.has(shot.state))
      .map((shot) => {
        const folded = repeats.get(shot.state);

        return folded ? { ...shot, repeats: folded } : shot;
      }),
  }));
};
