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

const toneOf = (to: Target | null) =>
  to === null ? 'class="text-et-tone-text" data-et-semantic-color="warning"' : 'class="text-et-surface-text"';

export const migrationCountsPage = (counts: MigrationCounts) => {
  const rows = counts.went;
  return html`<section class="flex w-130 max-w-full min-w-0 flex-col gap-space-2" data-mc-page>
    ${migrationCountsLine(counts)}${
      rows.length
        ? descriptionList({
            variant: 'stacked',
            attributes: 'data-mc-went',
            items: rows.map(({ drawing: name, to }) => ({
              term: html`<span ${toneOf(to)}>${labels.went(to)}</span>`,
              detail: labels.repeatsDrawing(labels.went(to), name)
                ? ''
                : html`<span class="text-ui-sm break-all text-et-surface-text-muted">${name}</span>`,
            })),
          })
        : ''
    }
  </section>`;
};

export const migrationCountsPageStyles = descriptionListStyles;

export default definePart({
  implements: 'apps/ethlete-studio/src/app/design-parts/migration-counts/migration-counts-page.component.ts',
  controls: {},
  note: 'Eine umgezogene Seite: die Zählzeile und darunter je Zeichnung eine Zeile, wohin sie ging, als Satz; der Zeichnungsname klein darunter, wenn das Ziel ihn nicht schon nennt; nicht sortiert in Warnfarbe.',
  states: {
    catalog: { counts: CATALOG },
    sorted: { counts: SORTED },
    'long-name': { counts: PLAYER },
  },
  describe: {
    catalog:
      'pages/catalog mit sechs Zeichnungen, eine noch nicht sortiert; prüfe, dass jede Zeile mit dem Ziel als Satz beginnt und grid nur klein darunter steht.',
    sorted: 'Alle sechs Zeichnungen sortiert; prüfe, dass keine Zeile warnt.',
    'long-name': 'Lange Seiten- und Zeichnungsnamen; prüfe, dass sie die Breite nicht sprengen.',
  },
  render: ({ counts }: Props) => drawing({ body: migrationCountsPage(counts), styles: migrationCountsPageStyles }),
});
