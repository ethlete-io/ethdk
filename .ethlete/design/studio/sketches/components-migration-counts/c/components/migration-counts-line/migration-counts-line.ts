import { definePart, drawing, html } from '@design-system';
import { SKETCHES_LABELS } from '../../../../../../../../apps/ethlete-studio/src/app/i18n/sketches-labels';

export type MigrationCountsLine = {
  page: string;
  today: number;
  switches: number;
  subParts: number;
  checker: number;
  unsorted: number;
};

type Props = { counts: MigrationCountsLine };

const labels = SKETCHES_LABELS.migration;

const CATALOG: MigrationCountsLine = {
  page: 'pages/catalog',
  today: 6,
  switches: 2,
  subParts: 2,
  checker: 1,
  unsorted: 1,
};

export const migrationCountsLine = (counts: MigrationCountsLine) =>
  html`<div class="flex w-130 max-w-full min-w-0 flex-col gap-space-1" data-mc-line>
    <p class="m-0 truncate text-ui-md font-ui-medium text-et-surface-text">${counts.page}</p>
    <p class="m-0 text-ui-sm text-et-surface-text-muted">
      <span class="text-et-surface-text">${labels.today(counts)}</span
      >${labels.sorted(counts) ? `, ${labels.sorted(counts)}` : ''}
    </p>
  </div>`;

export default definePart({
  implements: 'apps/ethlete-studio/src/app/design-parts/migration-counts/migration-counts-line.component.ts',
  controls: {},
  note: 'Die Zählzeile einer umgezogenen Seite: der Seitenpfad als Überschrift, darunter heute N Zeichnungen und die Zahl der sortierten, die die Liste nicht zeigt: K Schalter, Unterteile, Checker.',
  states: {
    catalog: { counts: CATALOG },
  },
  describe: {
    catalog:
      'pages/catalog mit sechs Zeichnungen; prüfe, dass die Zeile nur die fünf sortierten zählt und die nicht sortierte nicht nennt.',
  },
  render: ({ counts }: Props) => drawing({ body: migrationCountsLine(counts) }),
});
