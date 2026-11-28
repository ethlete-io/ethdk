import { formatFiles, Tree, visitNotIgnoredFiles } from '@nx/devkit';
import { createMigrationScope, MigrationScopeOptions } from '../migrate-query-error-labels/migration-scope.js';
import {
  NEW_BRACKET_ENTRY_POINT,
  OLD_BRACKET_PACKAGE,
  referencesOldBracketPackage,
  removeBracketDependencyFromManifest,
  rewriteBracketImportsInFile,
} from './bracket-entry-point.js';

type MigrationSchema = MigrationScopeOptions & {
  skipFormat?: boolean;
};

const SOURCE_FILE = /\.(?:[cm]?[jt]s|tsx|jsx)$/;

const isSourceFile = (filePath: string) => SOURCE_FILE.test(filePath) && !filePath.endsWith('.d.ts');

const isManifest = (filePath: string) =>
  (filePath === 'package.json' || filePath.endsWith('/package.json')) && !filePath.includes('node_modules/');

export default async function migrateBracketEntryPoint(tree: Tree, schema: MigrationSchema) {
  console.log(`\n🔎 Moving ${OLD_BRACKET_PACKAGE} imports to ${NEW_BRACKET_ENTRY_POINT}...`);

  const scope = createMigrationScope(tree, schema);

  console.log(`   Scope: ${scope.describe()}`);

  const rewritten: string[] = [];

  scope.visit(tree, (filePath) => {
    if (!isSourceFile(filePath)) return;

    const content = tree.read(filePath, 'utf-8');
    if (!content) return;

    const next = rewriteBracketImportsInFile(content);
    if (next === null) return;

    tree.write(filePath, next);
    rewritten.push(filePath);
  });

  const remaining: string[] = [];
  const manifests: string[] = [];

  visitNotIgnoredFiles(tree, '', (filePath) => {
    if (isManifest(filePath)) {
      manifests.push(filePath);
      return;
    }

    if (!isSourceFile(filePath)) return;

    const content = tree.read(filePath, 'utf-8');
    if (content && referencesOldBracketPackage(content)) remaining.push(filePath);
  });

  const cleanedManifests: string[] = [];

  if (remaining.length === 0) {
    for (const manifestPath of manifests) {
      const next = removeBracketDependencyFromManifest(tree.read(manifestPath, 'utf-8') ?? '{}');
      if (next === null) continue;

      tree.write(manifestPath, next);
      cleanedManifests.push(manifestPath);
    }
  }

  if (!schema.skipFormat) {
    await formatFiles(tree);
  }

  console.log(`\n✅ Rewrote the import in ${rewritten.length} file(s).`);

  if (cleanedManifests.length > 0) {
    console.log(
      `   Removed ${OLD_BRACKET_PACKAGE} from ${cleanedManifests.join(', ')}. Run your package manager's install.`,
    );
  }

  if (remaining.length > 0) {
    console.log(
      `\n⚠️  ${remaining.length} file(s) outside the scope still import ${OLD_BRACKET_PACKAGE}, so it stays in package.json:`,
    );

    for (const filePath of remaining) console.log(`   - ${filePath}`);
  }
}
