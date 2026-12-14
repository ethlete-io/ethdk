/** Other words a building block's name uses for an SDK part, by the SDK part's name (its selector without `et-`). */
export const SDK_PART_SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  carousel: ['slideshow', 'slides', 'karussell', 'diashow'],
  select: ['dropdown', 'combobox'],
  'tab-group': ['tabs'],
  'nav-tabs': ['tabs'],
  'progress-steps': ['stepper', 'wizard'],
  rating: ['stars'],
  notification: ['toast', 'snackbar'],
  pagination: ['pager', 'paginator'],
  'segmented-button-group': ['segmented', 'segments'],
  'tag-input': ['tags'],
};

/** Words that name an SDK part only sometimes, with the SDK parts they may mean: a match is a hint, never a refusal. */
export const SDK_PART_HINT_WORDS: Readonly<Record<string, readonly string[]>> = {
  slider: ['slider', 'carousel', 'scrollable'],
  rail: ['carousel', 'scrollable'],
  card: ['card'],
  grid: ['grid', 'masonry'],
  form: ['form'],
  label: ['label'],
  hint: ['hint'],
  description: ['description'],
  tab: ['tab'],
  menu: ['menu'],
  overlay: ['overlay'],
  picture: ['picture'],
  image: ['picture'],
  icon: ['icon'],
  counter: ['counter'],
  toolbar: ['toolbar'],
  collapse: ['collapse'],
  tree: ['tree'],
  toggle: ['switch'],
  loader: ['spinner'],
  popover: ['toggletip'],
};

export type SdkPartMatch = { words: string[]; parts: string[] };

const singularOf = (word: string) => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word);

const partsForWord = (word: string, sdkNames: ReadonlySet<string>) => {
  for (const candidate of new Set([word, singularOf(word)])) {
    const hinted = SDK_PART_HINT_WORDS[candidate];
    if (hinted) return { sure: false, parts: hinted.filter((part) => sdkNames.has(part)) };
    if (sdkNames.has(candidate)) return { sure: true, parts: [candidate] };
    const synonyms = Object.keys(SDK_PART_SYNONYMS).filter(
      (part) => sdkNames.has(part) && SDK_PART_SYNONYMS[part]?.includes(candidate),
    );
    if (synonyms.length) return { sure: true, parts: synonyms };
  }

  return null;
};

const merged = (matches: { word: string; parts: string[] }[]): SdkPartMatch | null =>
  matches.length
    ? {
        words: [...new Set(matches.map(({ word }) => word))],
        parts: [...new Set(matches.flatMap(({ parts }) => parts))],
      }
    : null;

type WordMatch = { word: string; parts: string[]; sure: boolean };

/**
 * Each run of words of a name or a text that names SDK parts, longest run first (`date-picker` before `date`), or names
 * one through a synonym of the table (`dropdown` → `select`). A `sure` match is deterministic; any other comes from a
 * word that names an SDK part only sometimes (`slider`, `card`) and is a hint.
 */
export const sdkPartWordsOf = (text: string, sdkNames: ReadonlySet<string>): WordMatch[] => {
  const words = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const covered = new Set<number>();
  const found: (WordMatch & { start: number })[] = [];

  for (let length = words.length; length > 0; length--)
    for (let start = 0; start + length <= words.length; start++) {
      const indices = Array.from({ length }, (_, offset) => start + offset);
      if (indices.some((index) => covered.has(index))) continue;
      const word = words.slice(start, start + length).join('-');
      const match = partsForWord(word, sdkNames);
      if (!match?.parts.length) continue;
      for (const index of indices) covered.add(index);
      found.push({ word, ...match, start });
    }

  return found.sort((a, b) => a.start - b.start).map(({ word, parts, sure }) => ({ word, parts, sure }));
};

/** The SDK parts a building block's kebab-case name names through its words (`hero-carousel` → `carousel`). */
export const sdkPartMatchOf = (
  name: string,
  sdkNames: ReadonlySet<string>,
): { sure: SdkPartMatch | null; maybe: SdkPartMatch | null } => {
  const matches = sdkPartWordsOf(name, sdkNames);

  return { sure: merged(matches.filter(({ sure }) => sure)), maybe: merged(matches.filter(({ sure }) => !sure)) };
};
