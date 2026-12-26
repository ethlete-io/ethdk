import { MigrationTaskReport } from '../migration-task-report.js';

export class QueryClientFeaturesMigrationReport extends MigrationTaskReport {
  constructor() {
    super({
      path: 'query-client-features-migration-tasks.md',
      idPrefix: 'QCF',
      title: 'Query Client Features Migration Follow-Up',
      generatorName: 'migrate-query-client-features',
      context: [
        'Multi-tab sync and query persistence used to be on by default and are now opt-in features of',
        '`createQueryClient`. The codemod is **behavior preserving**: every client that did not opt out',
        'gets `withMultiTabSync()` / `withQueryPersistence()` so it keeps working exactly as before.',
        'That is rarely what an app wants long term — dropping a feature it never relied on removes the',
        'whole subsystem from the bundle, so review each added feature and delete the ones you do not need.',
      ],
    });
  }
}
