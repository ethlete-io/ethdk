import { formatFiles, Tree, visitNotIgnoredFiles } from '@nx/devkit';
import { isPartContrastCandidate, removePartContrastField } from './part-contrast-field.js';

type MigrationSchema = {
  include?: string[];
  skipFormat?: boolean;
};

export default async function migratePartContrastField(tree: Tree, schema: MigrationSchema) {
  console.log('\n🔎 Removing the contrast field from definePart calls...');

  const roots = (schema.include ?? []).map((root) => root.replace(/\/$/, ''));

  console.log(`   Scope: ${roots.length > 0 ? roots.join(', ') : 'the whole workspace'}`);

  const changed: string[] = [];

  for (const root of roots.length > 0 ? roots : ['']) {
    visitNotIgnoredFiles(tree, root, (filePath) => {
      if (!isPartContrastCandidate(filePath)) return;

      const content = tree.read(filePath, 'utf-8');
      if (!content) return;

      const next = removePartContrastField(content);
      if (next === null) return;

      tree.write(filePath, next);
      changed.push(filePath);
    });
  }

  if (!schema.skipFormat) {
    await formatFiles(tree);
  }

  if (changed.length > 0) {
    console.log(`\n✅ Removed the contrast field in ${changed.length} file(s):`);
    for (const filePath of changed) console.log(`   ${filePath}`);
  } else {
    console.log('\n✅ Nothing to do.');
  }
}
