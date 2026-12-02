type StateAddress = { product: string; part: string; state: string };

const weights = new Map<string, number>();

const keyOf = ({ product, part, state }: StateAddress) => JSON.stringify([product, part, state]);

/** Keeps the size of a state's markup, the cost `inspect` orders its loads by. The largest size seen wins. */
export const recordStateWeight = (options: StateAddress & { weight: number }) => {
  const key = keyOf(options);

  weights.set(key, Math.max(weights.get(key) ?? 0, options.weight));
};

/** The largest markup size recorded for the state in this process; 0 where none was recorded. */
export const stateWeightOf = (address: StateAddress) => weights.get(keyOf(address)) ?? 0;
