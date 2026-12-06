import { GENRES, KATALOG, type Title } from '@shared/katalog';
import { iconMarkup } from '@ethlete/components/design/icon';
import { SDK_ICONS } from '@ethlete/components/design/icon-set';
import type { ControlInput } from '@design-system';
import { posterCard } from '@system/components/poster-card';

export type CatalogState = {
  query: string;
  az: boolean;
  filter: boolean;
  genre: string | null;
};

export const CATALOG_STATES = {
  grid: { query: '', az: false, filter: false, genre: null },
  search: { query: 'smile', az: false, filter: false, genre: null },
  'no-results': { query: 'zorro', az: false, filter: false, genre: null },
  'az-open': { query: '', az: true, filter: false, genre: null },
  'filter-open': { query: '', az: false, filter: true, genre: null },
  filtered: { query: '', az: false, filter: false, genre: 'horror' },
} satisfies Record<string, CatalogState>;

export type CatalogStateName = keyof typeof CATALOG_STATES;

export const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

const sortKey = (title: Title) => title.title.toLocaleLowerCase('de');

const initialOf = (title: Title) => {
  const first = title.title.charAt(0).toUpperCase();

  return /[A-Z]/.test(first) ? first : '#';
};

const SORTED = [...KATALOG].sort((a, b) => sortKey(a).localeCompare(sortKey(b), 'de'));

export const LETTERS_IN_USE = new Set(SORTED.map(initialOf));

export const genreLabel = (key: string) => GENRES[key] ?? key;

export const resultsOf = (state: CatalogState) =>
  SORTED.filter(
    (title) =>
      (state.query === '' || title.title.toLowerCase().includes(state.query.toLowerCase())) &&
      (state.genre === null || title.genres.includes(state.genre)),
  );

export const activeFilterCount = (state: CatalogState) => (state.genre === null ? 0 : 1);

export const groupsOf = (titles: Title[]) =>
  LETTERS.map((letter) => ({ letter, titles: titles.filter((title) => initialOf(title) === letter) })).filter(
    (group) => group.titles.length > 0,
  );

export const posterGrid = (titles: Title[]) =>
  `<div class="grid grid-cols-3 gap-x-2.5 gap-y-5 @min-[720px]:grid-cols-7 @min-[720px]:gap-x-5 @min-[720px]:gap-y-7">${titles
    .map((title) => `<div class="min-w-0">${posterCard(title)}</div>`)
    .join('')}</div>`;

export const resultCount = (count: number) => (count === 1 ? '1 Titel' : `${count} Titel`);

export const sdkIcon = (name: string) => {
  const icon = SDK_ICONS.find((candidate) => candidate.name === name);

  if (!icon) throw new Error(`catalog: SDK icon ${name} is missing`);

  return iconMarkup(icon, 'block size-full');
};

export const pressable = (kind: 'button' | 'row' | 'field') => ({
  kind,
  input: ['pointer', 'keyboard'] as ControlInput[],
});
