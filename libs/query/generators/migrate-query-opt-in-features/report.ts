import { MigrationTaskReport } from '../migration-task-report.js';

export class QueryOptInFeaturesMigrationReport extends MigrationTaskReport {
  constructor() {
    super({
      path: 'query-opt-in-features-migration-tasks.md',
      idPrefix: 'QOF',
      title: 'Query Opt-In Features Migration Follow-Up',
      generatorName: 'migrate-query-opt-in-features',
      context: [
        'Two things that used to be on by default are now opt-in features:',
        '',
        '- error-response parsing (HTML error pages, Symfony / class-validator violation lists) and the',
        '  default retry policy, now `withEthleteApiErrors()` on `createQueryClient`,',
        '- bearer-auth multi-tab sync and leader election, now `withBearerAuthMultiTabSync()` on',
        '  `createBearerAuthProvider` (the `multiTabSync` config option is gone).',
        '',
        'The codemod is **behavior preserving**: it adds the features every call site used to get for free.',
        'That is rarely what an app wants long term — an API that never answers with an HTML error page, or',
        'an app that is only ever open in one tab, ships that code for nothing. Review each added feature',
        'and delete the ones you do not need; `withEthleteApiErrors()` in particular splits into',
        '`withHtmlErrorParsing()`, `withSymfonyErrors()` and `withDefaultRetry()`.',
      ],
    });
  }
}
