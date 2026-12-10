const SIDE_NAMES = { top: 'oben', right: 'rechts', bottom: 'unten', left: 'links' } as const;

const SHOWN = 3;

type HintFact = { label: string; cutEdges: { side: keyof typeof SIDE_NAMES }[] };

/** The hint line of one kind of layout fact: the count, then up to three elements by tag and text, each cut one with the sides it is cut at. */
export const layoutHintOf = (title: string, facts: HintFact[]) => {
  const named = facts
    .slice(0, SHOWN)
    .map(({ label, cutEdges }) =>
      cutEdges.length ? `${label} (${cutEdges.map(({ side }) => SIDE_NAMES[side]).join(', ')})` : label,
    );
  const rest = facts.length - named.length;

  return (
    `${title}: ${facts.length} ${facts.length === 1 ? 'Element' : 'Elemente'} – ${named.join(', ')}` +
    (rest ? ` und ${rest} ${rest === 1 ? 'weiteres' : 'weitere'}` : '')
  );
};
