/**
 * Runs `work` over `items` with at most `limit` running at once; results keep the order of `items`. `work` gets the
 * lane (0 to limit - 1) it runs in, and a lane runs one item at a time.
 */
export const mapPool = async <T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T, lane: number, index: number) => Promise<R>,
): Promise<R[]> => {
  const results = new Array<R>(items.length);
  let next = 0;
  const runLane = async (lane: number) => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index] as T, lane, index);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, (_, lane) => runLane(lane)));

  return results;
};
