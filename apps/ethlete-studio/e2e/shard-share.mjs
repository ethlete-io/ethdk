const medianWeightOf = (weights) => {
  if (!weights.length) return 1;

  const sorted = weights.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

export const shardShareOf = (queue, shard, keyOf, weights = {}) => {
  const own = queue.filter((job) => job.ownShard);
  const rest = queue.filter((job) => !job.ownShard);

  if (shard.count === 1) return queue;

  const ownShards = own.length < shard.count ? own.length : Math.min(own.length, 1);
  const firstOwn = shard.count - ownShards + 1;

  if (ownShards && shard.index >= firstOwn) return ownShards === own.length ? [own[shard.index - firstOwn]] : own;

  const count = shard.count - ownShards;
  const known = rest.map((job) => weights[keyOf(job)]).filter((weight) => weight !== undefined);
  const fallback = medianWeightOf(known);
  const weightOf = (job) => weights[keyOf(job)] ?? fallback;
  const loads = Array.from({ length: count }, () => 0);
  const shardOf = new Map();

  for (const job of rest.toSorted((a, b) => weightOf(b) - weightOf(a) || (keyOf(a) < keyOf(b) ? -1 : 1))) {
    const lightest = loads.indexOf(Math.min(...loads));

    loads[lightest] += weightOf(job);
    shardOf.set(job, lightest);
  }

  return rest.filter((job) => shardOf.get(job) === shard.index - 1);
};

/** Sorts a shard's jobs so the longest starts first: by local timings in ms, else by the CI weight in s. Quiet jobs go last. */
export const runOrderOf = (queue, keyOf, { known = {}, weights = {}, quiet = () => false } = {}) => {
  const fallback = medianWeightOf(Object.values(weights));
  const expectedMs = (job) => known[keyOf(job)] ?? (weights[keyOf(job)] ?? fallback) * 1000;

  return queue.toSorted((a, b) => quiet(a) - quiet(b) || expectedMs(b) - expectedMs(a));
};
