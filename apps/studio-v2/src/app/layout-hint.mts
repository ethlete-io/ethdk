const SIDE_NAMES = { top: 'oben', right: 'rechts', bottom: 'unten', left: 'links' } as const;

const SHOWN = 3;

type HintFact = { label: string; cutEdges: { side: keyof typeof SIDE_NAMES }[] };

/** Equal labels once each, with "(Nx)" behind a repeated one. */
export const withCounts = (labels: string[]) => {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);

  return [...counts].map(([label, count]) => (count > 1 ? `${label} (${count}x)` : label));
};

/** The hint line of one kind of layout fact: the count, then up to three elements by tag and text, each cut one with the sides it is cut at. */
export const layoutHintOf = (title: string, facts: HintFact[]) => {
  const all = withCounts(
    facts.map(({ label, cutEdges }) =>
      cutEdges.length ? `${label} (${cutEdges.map(({ side }) => SIDE_NAMES[side]).join(', ')})` : label,
    ),
  );
  const named = all.slice(0, SHOWN);
  const rest = all.length - named.length;

  return (
    `${title}: ${facts.length} ${facts.length === 1 ? 'Element' : 'Elemente'} – ${named.join(', ')}` +
    (rest ? ` und ${rest} ${rest === 1 ? 'weiteres' : 'weitere'}` : '')
  );
};
