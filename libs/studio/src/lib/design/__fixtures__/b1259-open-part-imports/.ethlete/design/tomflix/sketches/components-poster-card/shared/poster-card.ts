import { KATALOG, type Title } from '@shared/katalog';

/** Draws one catalog title as a linked poster card; every variant exports it as `posterCard`. */
export type PosterCard = (title: Title, options?: { width?: number }) => string;

const FORMATS = ['4K', 'HDR', '3D'];

export const posterBadge = (title: Title) => {
  if (title.isNew) return title.kind === 'series' ? 'Neue Staffel' : 'Neu';

  return FORMATS.find((format) => title.versions.includes(format)) ?? null;
};

export const posterSubline = (title: Title) => {
  if (title.kind === 'movie') return String(title.year);

  return title.seasons === 1 ? '1 Staffel' : `${title.seasons ?? 0} Staffeln`;
};

export const posterWidth = (options?: { width?: number }) =>
  options?.width === undefined ? '' : ` style="width: ${options.width}px"`;

export type PosterCardProps = { title: string };

const titleNamed = (name: string) => {
  const found = KATALOG.find((title) => title.title === name);

  if (!found) throw new Error(`No catalog title "${name}".`);

  return found;
};

export const POSTER_CARD_STATES = {
  'film-4k': { title: "Ocean's Eleven" },
  'film-3d': { title: '10 Cloverfield Lane' },
  'film-new-all-formats': { title: 'Dune: Part Two' },
  'film-new': { title: 'Smile 2 - Siehst du es auch?' },
  series: { title: 'Arcane' },
  'series-one-season': { title: 'A Knight of the Seven Kingdoms' },
  'long-title': { title: 'Ballerina - From the World of John Wick' },
  'no-poster': { title: 'Vortex' },
  'no-badge': { title: 'John Williams: Live in Vienna' },
} satisfies Record<string, PosterCardProps>;

export const POSTER_CARD_DESCRIBE: Record<keyof typeof POSTER_CARD_STATES, string> = {
  'film-4k': "Ocean's Eleven, a film with a 4K version: the format badge; check that it reads on the poster.",
  'film-3d': '10 Cloverfield Lane, a film with a 3D version: the 3D badge.',
  'film-new-all-formats':
    'Dune: Part Two, new and in 4K, HDR and 3D: "Neu" outranks every format; check that only one badge shows.',
  'film-new': 'Smile 2, a new film: the accent "Neu" badge; check that it reads apart from a format badge.',
  series: 'Arcane, a series with two seasons: the subline says "2 Staffeln" instead of a year.',
  'series-one-season': 'A Knight of the Seven Kingdoms, one season: the subline says "1 Staffel".',
  'long-title': 'The longest title of the catalog: one line with an ellipsis; check that the card keeps its height.',
  'no-poster': 'Vortex has no poster: a typographic fallback instead of a broken image.',
  'no-badge': 'John Williams: Live in Vienna, 1080p only and not new: no badge at all.',
};

export const POSTER_CARD_WIDTHS = [112, 176];

export const posterTitleOf = (props: PosterCardProps) => titleNamed(props.title);
