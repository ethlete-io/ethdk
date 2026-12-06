import { definePart, drawing } from '@design-system';
import { button, buttonStyles } from '@ethlete/components/design/button';
import { chip, chipStyles } from '@ethlete/components/design/chip';
import { control } from '@ethlete/components/design/control';
import {
  CATALOG_STATES,
  genreLabel,
  pressable,
  resultCount,
  resultsOf,
  sdkIcon,
  type CatalogState,
} from '@shared/catalog';

const subpageRow = (label: string, value: string) =>
  control(
    `<button type="button" class="flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left hover:bg-(--et-surface-tint)/9">
      <span class="flex-1 text-[14px] leading-5 text-(--et-surface-text)">${label}</span>
      <span class="text-[13px] text-(--et-surface-text-muted)">${value}</span>
      <span class="flex size-4 -rotate-90 text-(--et-surface-text-muted)">${sdkIcon('et-chevron')}</span>
    </button>`,
    'catalog-filter-subpage',
  );

const kindChoice = () =>
  `<div role="radiogroup" aria-label="Art" class="flex gap-1.5">${['Alle', 'Filme', 'Serien']
    .map((label, index) => control(chip({ label, selection: 'radio', selected: index === 0 }), 'catalog-filter-kind'))
    .join('')}</div>`;

export const catalogFilter = (state: CatalogState) => {
  const canReset = state.genre !== null;

  return `<section data-et-auto-surface aria-label="Filter" class="catalog-filter flex flex-col gap-3 rounded-4xl border border-(--et-surface-border) bg-(--et-surface-background) p-3">
    <div class="flex flex-col gap-2 px-1 pt-1">
      <span class="text-[12px] font-semibold tracking-wide text-(--et-surface-text-muted) uppercase">Art</span>
      ${kindChoice()}
    </div>
    <div class="flex flex-col">
      ${subpageRow('Genre', state.genre === null ? 'Alle' : genreLabel(state.genre))}
      ${subpageRow('Jahre', 'Alle')}
      ${subpageRow('Fassung', 'Alle')}
      ${subpageRow('Sortierung', 'A–Z')}
    </div>
    <div class="flex gap-2 border-t border-(--et-surface-border) pt-3">
      ${canReset ? control(button({ label: 'Zurücksetzen', variant: 'outline' }), 'catalog-filter-reset') : ''}
      ${control(button({ label: `${resultCount(resultsOf(state).length)} anzeigen`, class: 'flex-1' }), 'catalog-filter-apply')}
    </div>
  </section>`;
};

export const CATALOG_FILTER_CONTROLS = {
  'catalog-filter-kind': pressable('button'),
  'catalog-filter-subpage': pressable('row'),
  'catalog-filter-reset': pressable('button'),
  'catalog-filter-apply': pressable('button'),
};

type Props = { state: keyof typeof CATALOG_STATES };

export default definePart<Props>({
  note: 'The filter overlay: Art chosen directly, Genre, Jahre, Fassung and Sortierung as subpage rows, Apply fixed at the bottom and Reset only when something is set.',
  styles: [buttonStyles, chipStyles].join('\n'),
  controls: CATALOG_FILTER_CONTROLS,
  states: { empty: { state: 'filter-open' }, active: { state: 'filtered' } },
  describe: {
    empty: 'Nothing set: Alle selected, every row says Alle, only Apply in the footer.',
    active: 'Genre Horror set: the Genre row shows Horror, Reset appears beside Apply with the narrowed count.',
  },
  render: ({ state }) =>
    drawing({ body: `<div class="w-xl p-4 text-(--et-surface-text)">${catalogFilter(CATALOG_STATES[state])}</div>` }),
});
