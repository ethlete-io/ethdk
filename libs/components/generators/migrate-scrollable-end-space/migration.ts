import { formatFiles, Tree } from '@nx/devkit';
import { createMigrationScope, MigrationScopeOptions } from '../migrate-query-error-labels/migration-scope.js';
import { isScrollableEndSpaceCandidate, removeScrollableEndSpace } from './scrollable-end-space.js';

type MigrationSchema = MigrationScopeOptions & {
  skipFormat?: boolean;
};

export default async function migrateScrollableEndSpace(tree: Tree, schema: MigrationSchema) {
  console.log('\n🔎 Removing --et-scrollable-buttons-end-space...');

  const scope = createMigrationScope(tree, schema);

  console.log(`   Scope: ${scope.describe()}`);

  const changed: string[] = [];

  scope.visit(tree, (filePath) => {
    if (!isScrollableEndSpaceCandidate(filePath)) return;

    const content = tree.read(filePath, 'utf-8');
    if (!content) return;

    const next = removeScrollableEndSpace(content);
    if (next === null) return;

    tree.write(filePath, next);
    changed.push(filePath);
  });

  if (!schema.skipFormat) {
    await formatFiles(tree);
  }

  if (changed.length > 0) {
    console.log(`\n✅ Removed the end-space declaration in ${changed.length} file(s):`);
    for (const filePath of changed) console.log(`   ${filePath}`);
  } else {
    console.log('\n✅ Nothing to do.');
  }
}
