/** Equal labels once each, with "(Nx)" behind a repeated one. */
export const withCounts = (labels: string[]) => {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);

  return [...counts].map(([label, count]) => (count > 1 ? `${label} (${count}x)` : label));
};
