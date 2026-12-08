import { existsSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { mergedNamesOf, mergedPartUsersOf, partImportPathOf } from './merged-parts.mts';

const hasValueImport = (clause: ts.ImportClause | undefined) => {
  if (!clause) return true;
  if (clause.isTypeOnly) return false;

  const bindings = clause.namedBindings;

  return (
    !!clause.name ||
    !bindings ||
    ts.isNamespaceImport(bindings) ||
    !bindings.elements.length ||
    bindings.elements.some((element) => !element.isTypeOnly)
  );
};

const valueImportsOf = (file: string) => {
  const imported = new Set<string>();
  if (!existsSync(file)) return imported;

  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
  for (const statement of source.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      hasValueImport(statement.importClause)
    ) {
      imported.add(statement.moduleSpecifier.text);
    }
  }

  return imported;
};

export const mergedPartValueUsersOf = (designRoot: string, product: string): Map<string, string[]> => {
  const candidates = mergedPartUsersOf(designRoot, product);
  const files = new Map(mergedNamesOf(designRoot, product).map(({ part, file }) => [part, file]));
  const imports = new Map<string, Set<string>>();

  for (const [part, users] of candidates) {
    const importPath = partImportPathOf(part);
    candidates.set(
      part,
      users.filter((user) => {
        const file = files.get(user);
        if (!file) return false;

        const valueImports = imports.get(user) ?? valueImportsOf(file);
        imports.set(user, valueImports);

        return valueImports.has(importPath);
      }),
    );
  }

  return candidates;
};
