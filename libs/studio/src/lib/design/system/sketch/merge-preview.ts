import { dirname } from 'path';
import { importedSharedOf, partUsersOf } from '../imports';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { editedSharedPathsOf } from './merge-shared';
import { overlaySketch } from './overlay';
import { Sketch, SketchMigrationEntry, sourceFilesIn } from './sketch';

export type MergePreview = { changed: string[]; shared: string[]; affected: string[] };

const SHOWN = new Set(['elements', 'pages']);

const sharedReachOf = (options: { product: ResolvedProduct; sketch: Sketch; variant: string; held: Set<string> }) => {
  const { product, held } = options;
  const edited = new Set(editedSharedPathsOf(options));

  if (edited.size === 0) return [];

  return product.parts
    .filter((part) => !held.has(partKeyOf(part)))
    .filter((part) =>
      importedSharedOf({ product, files: sourceFilesIn(dirname(part.file)) }).some(({ path }) => edited.has(path)),
    )
    .map(partKeyOf);
};

/**
 * What a merge of one variant changes: the parts the variant holds and, in `shared`, each other part that imports a
 * `shared/` file the variant edits (both in `changed`), and each element and page that uses one of them, directly or
 * through another part.
 */
export const mergePreviewOf = (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
}): MergePreview => {
  const users = partUsersOf(options.product);
  const held = new Set(overlaySketch(options).sketched);
  const shared = sharedReachOf({ ...options, held });
  const changed = new Set([...held, ...shared]);
  const reached = new Set<string>();
  const queue = [...changed];

  for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
    for (const user of users.get(key) ?? []) {
      if (reached.has(user)) continue;

      reached.add(user);
      queue.push(user);
    }
  }

  return {
    changed: [...changed].sort(),
    shared: shared.sort(),
    affected: [...reached].filter((key) => !changed.has(key) && SHOWN.has(key.split('/')[0] ?? '')).sort(),
  };
};

/** Per migrated page: how many drawings it has today, and where each went (null while it is unsorted). */
export type MigrationCounts = {
  page: string;
  today: number;
  switches: number;
  subParts: number;
  checker: number;
  unsorted: number;
  went: { drawing: string; to: NonNullable<SketchMigrationEntry['to']> | null }[];
};

export const migrationCountsOf = (sketch: Pick<Sketch, 'migration'>): MigrationCounts[] => {
  const migration = sketch.migration ?? [];

  return [...new Set(migration.map((entry) => entry.page))].map((page) => {
    const entries = migration.filter((entry) => entry.page === page);
    const count = (kind: NonNullable<SketchMigrationEntry['to']>['kind']) =>
      entries.filter((entry) => entry.to?.kind === kind).length;

    return {
      page,
      today: entries.length,
      switches: count('switch'),
      subParts: count('sub-part'),
      checker: count('checker'),
      unsorted: entries.filter((entry) => entry.to === undefined).length,
      went: entries.map((entry) => ({ drawing: entry.drawing, to: entry.to ?? null })),
    };
  });
};

const wentTextOf = (to: NonNullable<SketchMigrationEntry['to']> | null) => {
  if (to === null) return 'not sorted yet';
  if (to.kind === 'sub-part') return `sub-part ${to.part}`;
  if (to.kind === 'switch') return `switch ${to.name}=${to.value}`;

  return 'checker';
};

/** The merge view lines of a migrated page: the counts, then where each drawing went. */
export const migrationCountLinesOf = (sketch: Pick<Sketch, 'migration'>) =>
  migrationCountsOf(sketch).flatMap((counts) => [
    `${counts.page}: ${counts.today} drawings today; new: 1 drawing, ${counts.switches} switches` +
      (counts.subParts > 0 ? `, ${counts.subParts} sub-parts` : '') +
      (counts.checker > 0 ? `, ${counts.checker} to the checker` : '') +
      (counts.unsorted > 0 ? `, ${counts.unsorted} not sorted` : ''),
    ...counts.went.map(({ drawing, to }) => `  ${drawing} -> ${wentTextOf(to)}`),
  ]);
