import { definePart, drawing } from '@design-system';
import { control } from '@ethlete/components/design/control';
import { emptyState, emptyStateStyles } from '@ethlete/components/design/empty-state';
import { shellPrimary } from '@system/elements/shell-primary';
import posterCardPart from '@system/components/poster-card';
import alphabetPanelPart, { ALPHABET_PANEL_CONTROLS, alphabetPanel } from '@system/components/alphabet-panel';
import catalogFilterPart, { CATALOG_FILTER_CONTROLS, catalogFilter } from '@system/components/catalog-filter';
import catalogSearchPart, {
  CATALOG_SEARCH_CONTROLS,
  catalogSearch,
  searchSuggestions,
  unfoldPanel,
  type CatalogViewport,
} from '@system/components/catalog-search';
import {
  CATALOG_STATES,
  posterGrid,
  pressable,
  resultsOf,
  type CatalogState,
  type CatalogStateName,
} from '@shared/catalog';

const panelOf = (state: CatalogState, viewport: CatalogViewport, name: CatalogStateName) => {
  if (state.az) return { panel: unfoldPanel(alphabetPanel()), open: 'unfold' as const };
  if (state.filter)
    return {
      panel: `<div class="absolute top-[calc(100%+8px)] right-0 left-0 z-20 @min-[720px]:left-auto @min-[720px]:w-xl">${catalogFilter(state)}</div>`,
      open: 'anchor' as const,
    };
  if (viewport === 'desktop' && name === 'search')
    return { panel: unfoldPanel(searchSuggestions(state)), open: 'unfold' as const };

  return { panel: '', open: 'unfold' as const };
};

const body = (state: CatalogState) => {
  const hits = resultsOf(state);

  if (hits.length === 0)
    return `<div class="flex justify-center pt-16">${control(
      emptyState({
        heading: `Keine Treffer für „${state.query}“`,
        description: 'Prüfe die Schreibweise oder such nach einem anderen Titel.',
        action: 'Suche zurücksetzen',
        actionVariant: 'outline',
        icon: false,
      }),
      'catalog-reset-search',
    )}</div>`;

  return posterGrid(hits);
};

const page = (name: CatalogStateName, viewport: CatalogViewport) => {
  const state = CATALOG_STATES[name];

  return shellPrimary({
    active: 'katalog',
    viewport,
    toolbar: catalogSearch({ state, viewport, ...panelOf(state, viewport, name) }),
    body: body(state),
  });
};

type Props = { state: CatalogStateName };

export default definePart<Props>({
  note: 'Keeps the old catalog: one centred search capsule holds search, A–Z and Filter; A–Z and desktop suggestions unfold the capsule, Filter opens an anchored overlay, the grid runs 7 columns on desktop and 3 on phone.',
  madeBy: ['claude-opus-5-5'],
  styles: [
    posterCardPart.styles,
    catalogSearchPart.styles,
    catalogFilterPart.styles,
    alphabetPanelPart.styles,
    emptyStateStyles,
  ]
    .filter(Boolean)
    .join('\n'),
  controls: {
    ...CATALOG_SEARCH_CONTROLS,
    ...ALPHABET_PANEL_CONTROLS,
    ...CATALOG_FILTER_CONTROLS,
    'catalog-reset-search': pressable('button'),
  },
  states: {
    grid: { state: 'grid' },
    search: { state: 'search' },
    'no-results': { state: 'no-results' },
    'az-open': { state: 'az-open' },
    'filter-open': { state: 'filter-open' },
    filtered: { state: 'filtered' },
  },
  describe: {
    grid: 'The whole catalog A–Z under the capsule: 7 columns on desktop, 3 on phone.',
    search:
      '"smile" typed: 2 hits; on desktop the capsule unfolds into title suggestions, the genre shortcut and "als Titel suchen", on phone only the grid narrows.',
    'no-results': '"zorro" finds nothing: an empty state with a reset action in place of the grid.',
    'az-open': 'A–Z pressed: the capsule unfolds downward into the letter grid, 12 columns on desktop and 6 on phone.',
    'filter-open':
      'Filter pressed with nothing set: the overlay hangs under the capsule, right-aligned on desktop and full width on phone.',
    filtered:
      'Genre Horror applied: 4 titles, a removable Horror chip in the capsule on desktop, only the badge 1 on phone.',
  },
  render: ({ state }) =>
    drawing({
      body: `<div class="catalog-page @container min-h-full text-(--et-surface-text)">
        <div class="@max-[719px]:hidden">${page(state, 'desktop')}</div>
        <div class="@min-[720px]:hidden">${page(state, 'phone')}</div>
      </div>`,
    }),
});
