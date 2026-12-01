import { formatFiles, Tree } from '@nx/devkit';
import { createMigrationScope, MigrationScopeOptions } from '../migrate-query-error-labels/migration-scope.js';
import {
  importsEthleteComponents,
  isTabBarTemplateCandidate,
  removeActiveUnderlineInput,
} from './tab-bar-active-underline-input.js';

type MigrationSchema = MigrationScopeOptions & {
  skipFormat?: boolean;
};

export default async function migrateTabBarActiveUnderlineInput(tree: Tree, schema: MigrationSchema) {
  console.log('\n🔎 Removing the activeUnderline input from tab groups and nav tabs...');

  const scope = createMigrationScope(tree, schema);

  console.log(`   Scope: ${scope.describe()}`);

  const changed: string[] = [];
  const needsRule: string[] = [];

  scope.visit(tree, (filePath) => {
    if (!isTabBarTemplateCandidate(filePath)) return;

    const content = tree.read(filePath, 'utf-8');
    if (!content) return;
    if (filePath.endsWith('.ts') && !importsEthleteComponents(content)) return;

    const result = removeActiveUnderlineInput(content);
    if (result === null) return;

    tree.write(filePath, result.content);
    changed.push(filePath);
    if (result.disabled) needsRule.push(filePath);
  });

  if (!schema.skipFormat) {
    await formatFiles(tree);
  }

  if (changed.length === 0) {
    console.log('\n✅ Nothing to do.');
    return;
  }

  console.log(`\n✅ Removed the activeUnderline input in ${changed.length} file(s).`);

  if (needsRule.length > 0) {
    console.log(
      '\n⚠️  These files turned the active underline off or bound it to a value. Keep a bar without it with a host rule:',
    );
    for (const filePath of needsRule) console.log(`   ${filePath}`);
    console.log(
      "   .et-tab-group, .et-nav-tabs { --et-tab-bar-underline-size: 0px; --et-tab-baseline-size: 2px; }\n   .et-tab-group[data-variant='primary'], .et-nav-tabs[data-variant='primary'] { --et-tab-baseline-size: 3px; }",
    );
  }
}
