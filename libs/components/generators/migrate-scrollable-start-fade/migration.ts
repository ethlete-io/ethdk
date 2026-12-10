import { formatFiles, Tree } from '@nx/devkit';
import { createMigrationScope, MigrationScopeOptions } from '../migrate-query-error-labels/migration-scope.js';
import { isScrollableStartFadeCandidate, removeScrollableStartFade } from './scrollable-start-fade.js';

type MigrationSchema = MigrationScopeOptions & {
  skipFormat?: boolean;
};

export default async function migrateScrollableStartFade(tree: Tree, schema: MigrationSchema) {
  console.log('\n🔎 Removing --et-scrollable-start-fade and --et-scrollable-start-fade-size...');

  const scope = createMigrationScope(tree, schema);

  console.log(`   Scope: ${scope.describe()}`);

  const changed: string[] = [];

  scope.visit(tree, (filePath) => {
    if (!isScrollableStartFadeCandidate(filePath)) return;

    const content = tree.read(filePath, 'utf-8');
    if (!content) return;

    const next = removeScrollableStartFade(content);
    if (next === null) return;

    tree.write(filePath, next);
    changed.push(filePath);
  });

  if (!schema.skipFormat) {
    await formatFiles(tree);
  }

  if (changed.length > 0) {
    console.log(`\n✅ Replaced the start-fade custom properties in ${changed.length} file(s):`);
    for (const filePath of changed) console.log(`   ${filePath}`);
  } else {
    console.log('\n✅ Nothing to do.');
  }
}
