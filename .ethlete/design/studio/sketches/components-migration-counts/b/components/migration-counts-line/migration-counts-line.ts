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
  html`<p class="m-0 w-130 max-w-full min-w-0 text-ui-md text-et-surface-text-muted" data-mc-line>
    <span class="font-ui-medium break-all text-et-surface-text">${counts.page}</span> · ${labels.today(counts)} ·
    ${labels.fresh(counts)}
  </p>`;

export default definePart({
  implements: 'apps/ethlete-studio/src/app/design-parts/migration-counts/migration-counts-line.component.ts',
  controls: {},
  note: 'Die Zählzeile einer umgezogenen Seite als ein Fließtext: Seitenpfad, heute N Zeichnungen, neu 1 und K Schalter, Unterteile, Checker, nicht sortiert.',
  states: {
    catalog: { counts: CATALOG },
  },
  describe: {
    catalog: 'pages/catalog mit sechs Zeichnungen; prüfe Seitenpfad, „Heute 6 Zeichnungen“ und die Zeile darunter.',
  },
  render: ({ counts }: Props) => drawing({ body: migrationCountsLine(counts) }),
});
