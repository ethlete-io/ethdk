import { descriptionList, descriptionListStyles } from '@ethlete/components/design/description-list';
import { definePart, drawing, html } from '@design-system';
import { type MigrationCountsLine, migrationCountsLine } from '@system/components/migration-counts-line';
import { SKETCHES_LABELS } from '../../../../../../../../apps/ethlete-studio/src/app/i18n/sketches-labels';

type Target =
  { kind: 'sub-part'; part: string } | { kind: 'switch'; name: string; value: string } | { kind: 'checker' };

export type MigrationCounts = MigrationCountsLine & { went: { drawing: string; to: Target | null }[] };

type Props = { counts: MigrationCounts };

const labels = SKETCHES_LABELS.migration;

export const CATALOG: MigrationCounts = {
  page: 'pages/catalog',
  today: 6,
  switches: 2,
  subParts: 2,
  checker: 1,
  unsorted: 1,
  went: [
    { drawing: 'grid', to: null },
    { drawing: 'search', to: { kind: 'switch', name: 'state', value: 'search' } },
    { drawing: 'empty', to: { kind: 'switch', name: 'state', value: 'empty' } },
    { drawing: 'az-open', to: { kind: 'sub-part', part: 'components/alphabet-panel' } },
    { drawing: 'detail-open', to: { kind: 'sub-part', part: 'components/title-detail' } },
    { drawing: 'filtered', to: { kind: 'checker' } },
  ],
};

export const SORTED: MigrationCounts = {
  ...CATALOG,
  unsorted: 0,
  switches: 3,
  went: CATALOG.went.map((entry) =>
    entry.to === null ? { ...entry, to: { kind: 'switch', name: 'state', value: 'grid' } } : entry,
  ),
};

export const PLAYER: MigrationCounts = {
  page: 'pages/player-settings-and-subtitles',
  today: 2,
  switches: 1,
  subParts: 0,
  checker: 0,
  unsorted: 1,
  went: [
    { drawing: 'subtitles-open', to: { kind: 'switch', name: 'panel', value: 'subtitles' } },
    { drawing: 'settings-open-with-a-long-drawing-name', to: null },
  ],
};

const detailOf = (to: Target | null) =>
  to === null
    ? html`<span class="text-et-tone-text" data-et-semantic-color="warning">${labels.went(to)}</span>`
    : labels.went(to);

const shown = (went: MigrationCounts['went']) => went.filter(({ to }) => to === null);

export const termWidthOf = (pages: MigrationCounts[]) =>
  Math.max(0, ...pages.flatMap(({ went }) => went.map(({ drawing: name }) => name.length)));

export const migrationCountsPage = (counts: MigrationCounts, termWidth = termWidthOf([counts])) => {
  const rows = shown(counts.went);
  return html`<section class="flex w-130 max-w-full min-w-0 flex-col gap-space-1" data-mc-page>
    ${migrationCountsLine(counts)}${
      rows.length
        ? descriptionList({
            variant: 'inline',
            attributes: `data-mc-went style="font-size: var(--et-description-list-term-font-size); --et-description-list-term-min-width: ${termWidth}ch"`,
            items: rows.map(({ drawing: name, to }) => ({ term: name, detail: detailOf(to) })),
          })
        : ''
    }
  </section>`;
};

export const migrationCountsPageStyles = descriptionListStyles;

export default definePart({
  implements: 'apps/ethlete-studio/src/app/design-parts/migration-counts/migration-counts-page.component.ts',
  controls: {},
  note: 'Eine umgezogene Seite: die Zählzeile und darunter nur die noch nicht sortierten Zeichnungen in der SDK-Beschreibungsliste; sortierte nennt nur die Zählzeile.',
  states: {
    catalog: { counts: CATALOG },
    sorted: { counts: SORTED },
    'long-name': { counts: PLAYER },
  },
  describe: {
    catalog:
      'pages/catalog mit sechs Zeichnungen, eine noch nicht sortiert; prüfe, dass nur grid in Warnfarbe unter der Zählzeile steht.',
    sorted: 'Alle sechs Zeichnungen sortiert; prüfe, dass nur die Zählzeile bleibt.',
    'long-name': 'Lange Seiten- und Zeichnungsnamen; prüfe, dass sie die Breite nicht sprengen.',
  },
  render: ({ counts }: Props) => drawing({ body: migrationCountsPage(counts), styles: migrationCountsPageStyles }),
});
