import { Part } from './define-part';

const keptBy = <T>(items: readonly T[] | undefined, keep: (item: T) => boolean) => items?.filter(keep);
const ALL_STATES = Symbol.for('ethlete.studio.atRest.states');

/**
 * `part` drawn only in its first state and the states `asks` names, as round 1 of an override sketch draws each
 * variant. `sketch new --override` wraps the variant's `definePart(...)` in it; a later round and the merge remove it.
 */
export const atRest = <TProps, TState extends string>(
  part: Part<TProps, TState>,
  asks: readonly string[] = [],
): Part<TProps, TState> => {
  const names = Object.keys(part.states) as TState[];
  const kept = new Set<string>([...names.slice(0, 1), ...asks.filter((ask) => names.includes(ask as TState))]);
  const has = (state: string) => kept.has(state);
  const pick = <T>(record: Record<string, T> | undefined) =>
    record && (Object.fromEntries(Object.entries(record).filter(([state]) => has(state))) as Record<TState, T>);
  const rows = part.grid
    ? Object.entries(part.grid.rows).flatMap(([label, cells]) => {
        const left = Object.entries(cells).filter(([, state]) => has(state as string));

        return left.length === 0 ? [] : [[label, Object.fromEntries(left)] as const];
      })
    : [];

  const atRestPart = {
    ...part,
    [ALL_STATES]: names,
    states: pick(part.states) as Record<TState, TProps>,
    describe: pick(part.describe) as Record<TState, string>,
    grid: part.grid && rows.length > 0 ? { ...part.grid, rows: Object.fromEntries(rows) } : undefined,
    groups: part.groups
      ?.map((group) => ({ ...group, states: group.states.filter(has) }))
      .filter((group) => group.states.length > 0),
    scrolls: keptBy(part.scrolls, has),
    motions:
      part.motions &&
      Object.fromEntries(
        Object.entries(part.motions).filter(([, motion]) => has(motion.from as string) && has(motion.to as string)),
      ),
    unreachable: keptBy(part.unreachable, ({ from, to }) => has(from) && has(to)),
    rules: keptBy(part.rules, ({ to }) => has(to)),
  };

  return atRestPart;
};
