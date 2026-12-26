type DrawnRow = { row: unknown; element: Element; given: readonly unknown[] };

const oneLine = (text: string) => text.replace(/\s+/gu, ' ').trim();

const textsIn = (element: Element) =>
  [
    element.textContent ?? '',
    // eslint-disable-next-line ethlete/no-dom-query -- a drawn part comes from the agent's own markup
    ...[element, ...element.querySelectorAll('[alt], [aria-label]')].flatMap((one) => [
      one.getAttribute('alt') ?? '',
      one.getAttribute('aria-label') ?? '',
    ]),
  ]
    .map(oneLine)
    .join('\n');

const wordsIn = (values: readonly unknown[]) => [
  ...new Set(
    values.flatMap((value) => (typeof value === 'string' || typeof value === 'number' ? [oneLine(`${value}`)] : [])),
  ),
];

const placeIn = (text: string, word: string) =>
  text.search(new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[\\^$.*+?()[\]{}|/]/gu, '\\$&')}(?![\\p{L}\\p{N}])`, 'u'));

/** The texts of a row in the order its element shows them; when it shows none, the first text the row holds. */
const namesOf = ({ row, element, given }: DrawnRow) => {
  const own = typeof row === 'object' && row ? Object.values(row) : [row];
  const words = wordsIn([...own, ...given]).filter(Boolean);
  const text = textsIn(element);
  const shown = words
    .map((word) => ({ word, at: placeIn(text, word) }))
    .filter(({ at }) => at > -1)
    .sort((one, other) => one.at - other.at || other.word.length - one.word.length)
    .map(({ word }) => word);

  return shown.length ? shown : words.slice(0, 1);
};

const MOST_NAMES = 3;

/** One name per row from its own data: the first text its element shows, and the next ones where rows share it; empty for a row without a text. */
export const entryLabelsOf = (rows: readonly DrawnRow[]) => {
  const names = rows.map(namesOf);
  let labels = names.map(([first]) => first ?? '');
  for (let count = 2; count <= MOST_NAMES; count += 1) {
    const before = labels;
    labels = before.map((label, at) =>
      before.indexOf(label) === before.lastIndexOf(label) ? label : (names[at] ?? []).slice(0, count).join(' · '),
    );
  }

  return labels;
};
