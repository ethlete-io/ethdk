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

const detailOf = ({ drawing: name, to }: MigrationCounts['went'][number]) =>
  html`<span class="flex min-w-0 flex-col">
    <span ${toneOf(to)}>${labels.wentShort(to)}</span>
    ${labels.repeatsDrawing(labels.wentShort(to), name) ? '' : html`<span class="truncate text-ui-sm text-et-surface-text-muted">${name}</span>`}
  </span>`;

export const migrationCountsPage = (counts: MigrationCounts) =>
  html`<section class="flex w-130 max-w-full min-w-0 flex-col gap-space-2" data-mc-page>
    ${migrationCountsLine(counts)}${
      counts.went.length
        ? descriptionList({
            variant: 'inline',
            attributes: 'data-mc-went style="--et-description-list-term-min-width: 9ch"',
            items: counts.went.map((entry) => ({
              term: html`<span class="text-ui-sm text-et-surface-text-muted">${labels.kind(entry.to)}</span>`,
              detail: detailOf(entry),
            })),
          })
        : ''
    }
  </section>`;

export const migrationCountsPageStyles = descriptionListStyles;

export default definePart({
  implements: 'apps/ethlete-studio/src/app/design-parts/migration-counts/migration-counts-page.component.ts',
  controls: {},
  note: 'Eine umgezogene Seite: die Zählzeile und darunter die SDK-Beschreibungsliste mit der Art des Ziels links (Schalter, Unterteil, Checker; bei nicht sortierten leer) und rechts dem Ziel, der Zeichnungsname klein darunter, wenn das Ziel ihn nicht schon nennt; nicht sortiert in Warnfarbe.',
  states: {
    catalog: { counts: CATALOG },
    sorted: { counts: SORTED },
    'long-name': { counts: PLAYER },
  },
  describe: {
    catalog:
      'pages/catalog mit sechs Zeichnungen, eine noch nicht sortiert; prüfe die Art links, das Ziel rechts und dass grid nur klein unter „noch nicht sortiert“ steht.',
    sorted: 'Alle sechs Zeichnungen sortiert; prüfe, dass keine Zeile warnt.',
    'long-name': 'Lange Seiten- und Zeichnungsnamen; prüfe, dass sie die Breite nicht sprengen.',
  },
  render: ({ counts }: Props) => drawing({ body: migrationCountsPage(counts), styles: migrationCountsPageStyles }),
});
