const USE_STRIP = 4;

const SIZE_SEPARATOR = ' · ';

export type CaseRows = { states: string[]; columns: number; restStart: string | null };

const caseOf = (state: string) => {
  const at = state.lastIndexOf(SIZE_SEPARATOR);

  return at === -1 ? state : state.slice(0, at);
};

/**
 * Lays the sized states of a part out as one use strip and one row of the remaining cases: each case once, at the
 * first size it is drawn in. `<case> · <size>` is the name a sized state carries; `restStart` opens the second row.
 */
export const caseRowsOf = (states: readonly string[]): CaseRows => {
  const seen = new Set<string>();
  const shown = states.filter((state) => {
    const name = caseOf(state);

    if (seen.has(name)) return false;

    seen.add(name);

    return true;
  });
  const rest = shown.slice(USE_STRIP);

  return {
    states: shown,
    columns: Math.max(1, Math.min(USE_STRIP, shown.length), rest.length),
    restStart: rest[0] ?? null,
  };
};
