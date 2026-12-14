export type ComparedTarget = { path: number[]; label: string };
export type ComparedInteraction<S extends string> = ComparedTarget & { state: S };

/**
 * The interactions whose forced render differs between `before` and `after`. A target repeated with the same
 * `signatureOf` in one state (a calendar day, a time slot) is compared once: `differenceOf` takes a full render
 * snapshot, so every skipped repeat saves two.
 */
export const changedInteractionsOf = <S extends string>({
  states,
  targetsOf,
  signatureOf,
  differenceOf,
}: {
  states: readonly S[];
  targetsOf: (state: S) => readonly ComparedTarget[];
  signatureOf: (target: ComparedTarget) => string;
  differenceOf: (side: 'before' | 'after', interaction: ComparedInteraction<S>) => string;
}) => {
  const changed: ComparedInteraction<S>[] = [];

  for (const state of states) {
    const targets = new Map(targetsOf(state).map((target) => [target.path.join('.'), target]));
    const compared = new Set<string>();
    const seen = new Set<string>();

    for (const target of targets.values()) {
      const signature = signatureOf(target);

      if (compared.has(signature)) continue;
      compared.add(signature);

      const interaction = { ...target, state };
      const old = differenceOf('before', interaction);
      const next = differenceOf('after', interaction);
      const pair = JSON.stringify([old, next]);

      if (old === next || seen.has(pair)) continue;
      seen.add(pair);
      changed.push(interaction);
    }
  }

  return changed;
};
