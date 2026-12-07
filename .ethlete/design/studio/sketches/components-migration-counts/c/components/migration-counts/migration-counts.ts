import { definePart, drawing, html } from '@design-system';
import {
  CATALOG,
  type MigrationCounts,
  migrationCountsPage,
  migrationCountsPageStyles,
  PLAYER,
  termWidthOf,
} from '@system/components/migration-counts-page';

type Props = { counts: MigrationCounts[] };

const render = ({ counts }: Props) =>
  drawing({
    body: html`<div class="flex w-130 max-w-full flex-col gap-space-3 p-space-3" data-migration-counts>
      ${counts.map((page) => migrationCountsPage(page, termWidthOf(counts))).join('')}
    </div>`,
    styles: migrationCountsPageStyles,
  });

export default definePart({
  implements: 'apps/ethlete-studio/src/app/design-parts/migration-counts/migration-counts.component.ts',
  controls: {},
  note: 'Über der Leinwand eines Seiten-Sketchs, der Seiten mit mehreren Zeichnungen umzieht: je umgezogene Seite der Seiten-Teil migration-counts-page, untereinander; die Zeichnungsspalte ist über alle Seiten gleich breit.',
  states: {
    catalog: { counts: [CATALOG] },
    'two-pages': { counts: [CATALOG, PLAYER] },
  },
  describe: {
    catalog: 'Eine umgezogene Seite pages/catalog; prüfe Abstand über und unter dem Seiten-Teil.',
    'two-pages':
      'Zwei umgezogene Seiten untereinander; prüfe, dass jede Seite ihre eigene Zählzeile hat und der Abstand sie trennt.',
  },
  render,
});
