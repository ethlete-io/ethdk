import { definePart, drawing, svgAsset } from '@design-system';
import { badge, badgeStyles } from '@ethlete/components/design/badge';
import { button, buttonStyles, iconButton, iconButtonStyles } from '@ethlete/components/design/button';
import { chip, chipStyles } from '@ethlete/components/design/chip';
import { control } from '@ethlete/components/design/control';
import { textInput, textInputStyles } from '@ethlete/components/design/input';
import search from '@assets/catalog/search.svg?raw';
import {
  CATALOG_STATES,
  pressable,
  activeFilterCount,
  genreLabel,
  resultCount,
  resultsOf,
  sdkIcon,
  type CatalogState,
} from '@shared/catalog';
import css from './catalog-search.css?inline';

export type CatalogViewport = 'desktop' | 'phone';

type SearchOptions = { state: CatalogState; viewport: CatalogViewport; panel?: string; open?: 'unfold' | 'anchor' };

const searchIcon = `<span class="flex size-4.5 shrink-0 text-(--et-surface-text-muted)">${svgAsset(search, { size: '100%', class: 'block' })}</span>`;

const criteriaChips = (state: CatalogState, viewport: CatalogViewport) =>
  viewport === 'desktop' && state.genre !== null
    ? `<span class="pointer-events-auto ml-1.5 flex items-center gap-1">${control(
        chip({
          label: genreLabel(state.genre),
          removable: true,
          removeAttributes: `aria-label="${genreLabel(state.genre)} entfernen"`,
        }),
        'catalog-criterion',
      )}</span>`
    : '';

const field = (state: CatalogState, viewport: CatalogViewport) =>
  `<div class="min-w-0 flex-1">${control(
    textInput({
      id: `catalog-search-${viewport}`,
      value: state.query || undefined,
      placeholder: state.genre !== null && viewport === 'desktop' ? 'Weiter eingrenzen …' : 'Titel suchen …',
      prefix: `<span class="flex items-center">${searchIcon}${criteriaChips(state, viewport)}</span>`,
    }),
    'catalog-search-field',
  )}</div>`;

const countBadge = (count: number, className: string) =>
  count === 0
    ? ''
    : `<span class="${className}">${badge({ label: String(count), variant: 'filled', size: 'sm', attributes: `aria-label="${count} Filter aktiv"` })}</span>`;

const filterToggle = (state: CatalogState, viewport: CatalogViewport) => {
  const count = activeFilterCount(state);

  if (viewport === 'phone')
    return `<span class="relative flex shrink-0">${control(
      iconButton({
        icon: `<span class="flex size-5">${sdkIcon('et-filter')}</span>`,
        ariaLabel: count === 0 ? 'Filter' : `Filter, ${count} aktiv`,
        variant: 'tonal',
        pressed: state.filter,
      }),
      'catalog-filter-toggle',
    )}${countBadge(count, 'pointer-events-none absolute -top-1 -right-1 flex')}</span>`;

  return control(
    button({
      label: `<span class="flex items-center gap-2">Filter${countBadge(count, 'flex')}</span>`,
      icon: `<span class="flex size-4.5">${sdkIcon('et-filter')}</span>`,
      variant: 'tonal',
      pressed: state.filter,
      class: 'shrink-0',
    }),
    'catalog-filter-toggle',
  );
};

const azToggle = (state: CatalogState) =>
  control(button({ label: 'A–Z', variant: 'transparent', pressed: state.az, class: 'shrink-0' }), 'catalog-az-toggle');

const OPEN_CLASSES = {
  anchor: '[:has(>&)]:relative',
  unfold: '[:has(>&)]:relative [:has(>&)]:rounded-t-[26px] [:has(>&)]:rounded-b-none [:has(>&)]:border-b-transparent',
};

export const catalogSearch = ({ state, viewport, panel = '', open = 'unfold' }: SearchOptions) =>
  `<div class="catalog-search flex min-w-0 flex-1 items-center gap-1 ${panel ? OPEN_CLASSES[open] : ''}">
    ${field(state, viewport)}${azToggle(state)}${filterToggle(state, viewport)}${panel}
  </div>`;

export const unfoldPanel = (content: string) =>
  `<div data-et-auto-surface class="absolute top-full -right-px -left-px z-20 rounded-b-[26px] border border-t-0 border-(--et-surface-border) bg-(--et-surface-next-background) px-4 pb-4">
    <div class="border-t border-(--et-surface-border) pt-3">${content}</div>
  </div>`;

const suggestionRow = (mark: string, label: string, hint: string, count: string, highlighted = false) =>
  control(
    `<button type="button" class="flex w-full items-center gap-3 rounded-[14px] px-2 py-2 text-left ${
      highlighted ? 'bg-(--et-surface-tint)/12' : ''
    }">
      <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-(--et-surface-tint)/12 text-[13px] text-(--et-surface-text-muted)">${mark}</span>
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="truncate text-[14px] leading-5 font-semibold text-(--et-surface-text)">${label}</span>
        <span class="text-[12px] leading-4 text-(--et-surface-text-muted)">${hint}</span>
      </span>
      <span class="shrink-0 text-[12px] text-(--et-surface-text-muted)">${count}</span>
    </button>`,
    'catalog-suggestion',
  );

export const searchSuggestions = (state: CatalogState) => {
  const hits = resultsOf(state);
  const genre = hits[0]?.genres[0];
  const genreRow =
    genre === undefined
      ? ''
      : suggestionRow(
          '+',
          `In ${genreLabel(genre)} suchen`,
          'Genre hinzufügen, Text behalten',
          resultCount(hits.length),
        );

  return `<div class="flex flex-col gap-0.5" role="listbox" aria-label="Vorschläge">
    ${hits
      .map((hit, index) =>
        suggestionRow(
          `<span class="flex size-4">${svgAsset(search, { size: '100%', class: 'block' })}</span>`,
          hit.title,
          `${hit.kind === 'movie' ? 'Film' : 'Serie'} · ${hit.year}`,
          '',
          index === 0,
        ),
      )
      .join('')}
    ${genreRow}
    ${suggestionRow('Aa', `„${state.query}“ als Titel suchen`, 'Eingabe als Text behalten', resultCount(hits.length))}
    <p class="mt-2 px-2 text-[12px] text-(--et-surface-text-subtle)">Enter sucht Titel · ↑↓ Vorschlag wählen</p>
  </div>`;
};

export const CATALOG_SEARCH_CONTROLS = {
  'catalog-search-field': pressable('field'),
  'catalog-criterion': pressable('button'),
  'catalog-az-toggle': pressable('button'),
  'catalog-filter-toggle': pressable('button'),
  'catalog-suggestion': pressable('row'),
};

type Props = { state: keyof typeof CATALOG_STATES; viewport: CatalogViewport; suggestions: boolean };

const frame = (viewport: CatalogViewport, content: string) =>
  `<div class="shell-primary p-4 text-(--et-surface-text)"><div class="relative flex h-13 items-center gap-1 rounded-full border border-(--et-surface-border) bg-(--et-surface-next-background) px-1.5 ${
    viewport === 'desktop' ? 'w-190' : 'w-xl'
  }">${content}</div><div class="h-60"></div></div>`;

export default definePart<Props>({
  note: 'The catalog toolbar inside the shell capsule: search field with up to two criteria chips on desktop, A–Z and Filter with the active-filter badge; typed search unfolds the capsule into suggestions on desktop.',
  styles: [textInputStyles, buttonStyles, iconButtonStyles, chipStyles, badgeStyles, css].join('\n'),
  controls: CATALOG_SEARCH_CONTROLS,
  states: {
    'desktop-empty': { state: 'grid', viewport: 'desktop', suggestions: false },
    'desktop-typed': { state: 'search', viewport: 'desktop', suggestions: true },
    'desktop-filtered': { state: 'filtered', viewport: 'desktop', suggestions: false },
    'phone-empty': { state: 'grid', viewport: 'phone', suggestions: false },
    'phone-filtered': { state: 'filtered', viewport: 'phone', suggestions: false },
  },
  describe: {
    'desktop-empty': 'Empty search with A–Z and labelled Filter on the right.',
    'desktop-typed':
      '"smile" typed: the capsule unfolds into two title suggestions, the genre shortcut and the literal search.',
    'desktop-filtered': 'Genre Horror active: a removable chip after the search icon and the badge 1 on Filter.',
    'phone-empty': 'Phone: search, A–Z and an icon-only Filter.',
    'phone-filtered': 'Phone with Horror active: no chip, only the badge 1 on the Filter icon.',
  },
  render: ({ state, viewport, suggestions }) => {
    const current = CATALOG_STATES[state];

    return drawing({
      body: frame(
        viewport,
        catalogSearch({
          state: current,
          viewport,
          panel: suggestions ? unfoldPanel(searchSuggestions(current)) : '',
        }),
      ),
    });
  },
});
