import { loadTypeScript, ts } from '../lazy-typescript';

const PER_SOURCE_LIMIT = 512;

/**
 * Wraps a pure function of a source text so it runs once per text; the last 512 texts are kept. Callers share the
 * result, so never mutate it.
 */
export const perSource = <T>(of: (source: string) => T): ((source: string) => T) => {
  const known = new Map<string, T>();

  return (source) => {
    if (known.has(source)) {
      const value = known.get(source) as T;

      known.delete(source);
      known.set(source, value);

      return value;
    }

    const value = of(source);

    known.set(source, value);

    const oldest = known.size > PER_SOURCE_LIMIT ? known.keys().next().value : undefined;

    if (oldest !== undefined) known.delete(oldest);

    return value;
  };
};

/** The syntax tree of a TS source, parsed once per text and shared by every caller, so never mutate it. */
export const sourceFileOf = perSource((source) =>
  loadTypeScript().createSourceFile('part.ts', source, loadTypeScript().ScriptTarget.Latest, true),
);

const nodesOf = perSource((source) => {
  const nodes: ts.Node[] = [];
  const visit = (node: ts.Node) => {
    nodes.push(node);
    loadTypeScript().forEachChild(node, visit);
  };

  visit(sourceFileOf(source));

  return nodes;
});

/** The module specifiers a TS file imports, static and dynamic. */
export const importsOf = perSource((source) =>
  loadTypeScript()
    .preProcessFile(source, true, true)
    .importedFiles.map((imported) => imported.fileName),
);

/** The text of each string literal and template chunk, so markup and inline CSS can be scanned. */
export const textsOf = perSource((source) =>
  nodesOf(source).flatMap((node) =>
    loadTypeScript().isStringLiteral(node) ||
    loadTypeScript().isNoSubstitutionTemplateLiteral(node) ||
    loadTypeScript().isTemplateHead(node) ||
    loadTypeScript().isTemplateMiddle(node) ||
    loadTypeScript().isTemplateTail(node)
      ? [node.text]
      : [],
  ),
);

/** The name of each function a TS file calls, `requestAnimationFrame` for `window.requestAnimationFrame(…)` too. */
export const calledNamesOf = perSource((source) =>
  nodesOf(source).flatMap((node) => {
    if (!loadTypeScript().isCallExpression(node)) return [];

    const callee = node.expression;

    if (loadTypeScript().isIdentifier(callee)) return [callee.text];
    if (loadTypeScript().isPropertyAccessExpression(callee)) return [callee.name.text];

    return [];
  }),
);

const hasExportKeyword = (node: ts.Node) =>
  loadTypeScript().canHaveModifiers(node) &&
  (loadTypeScript().getModifiers(node) ?? []).some((m) => m.kind === loadTypeScript().SyntaxKind.ExportKeyword);

const hasDefaultKeyword = (node: ts.Node) =>
  loadTypeScript().canHaveModifiers(node) &&
  (loadTypeScript().getModifiers(node) ?? []).some((m) => m.kind === loadTypeScript().SyntaxKind.DefaultKeyword);

const declaredNamesOf = (statement: ts.Statement): string[] => {
  if (loadTypeScript().isVariableStatement(statement))
    return statement.declarationList.declarations.flatMap((declaration) =>
      loadTypeScript().isIdentifier(declaration.name) ? [declaration.name.text] : [],
    );
  if (hasDefaultKeyword(statement)) return ['default'];
  if (
    (loadTypeScript().isFunctionDeclaration(statement) ||
      loadTypeScript().isClassDeclaration(statement) ||
      loadTypeScript().isInterfaceDeclaration(statement) ||
      loadTypeScript().isTypeAliasDeclaration(statement) ||
      loadTypeScript().isEnumDeclaration(statement)) &&
    statement.name
  )
    return [statement.name.text];

  return [];
};

/** The names a TS module exports, `default` for its default export; a bare `export *` adds none. */
export const exportedNamesOf = (source: string): string[] =>
  sourceFileOf(source).statements.flatMap((statement) => {
    if (loadTypeScript().isExportAssignment(statement)) return ['default'];
    if (loadTypeScript().isExportDeclaration(statement))
      return statement.exportClause && loadTypeScript().isNamedExports(statement.exportClause)
        ? statement.exportClause.elements.map((element) => element.name.text)
        : [];

    return hasExportKeyword(statement) ? declaredNamesOf(statement) : [];
  });

/**
 * The names a TS module takes from each module it imports or re-exports from, by specifier; `'*'` when it takes the
 * whole module (`import * as`, `export *`, a dynamic `import()`).
 */
export const importedNamesOf = (source: string): Map<string, Set<string>> => {
  const taken = new Map<string, Set<string>>();
  const take = (specifier: ts.Expression | undefined, names: string[]) => {
    if (!specifier || !loadTypeScript().isStringLiteralLike(specifier)) return;

    const known = taken.get(specifier.text) ?? new Set<string>();

    names.forEach((name) => known.add(name));
    taken.set(specifier.text, known);
  };

  for (const node of nodesOf(source)) {
    if (loadTypeScript().isImportDeclaration(node)) {
      const clause = node.importClause;
      const bindings = clause?.namedBindings;

      take(node.moduleSpecifier, [
        ...(clause?.name ? ['default'] : []),
        ...(bindings && loadTypeScript().isNamespaceImport(bindings) ? ['*'] : []),
        ...(bindings && loadTypeScript().isNamedImports(bindings)
          ? bindings.elements.map((element) => (element.propertyName ?? element.name).text)
          : []),
      ]);
    } else if (loadTypeScript().isExportDeclaration(node)) {
      const clause = node.exportClause;

      take(
        node.moduleSpecifier,
        clause && loadTypeScript().isNamedExports(clause)
          ? clause.elements.map((element) => (element.propertyName ?? element.name).text)
          : ['*'],
      );
    } else if (
      loadTypeScript().isCallExpression(node) &&
      node.expression.kind === loadTypeScript().SyntaxKind.ImportKeyword
    ) {
      take(node.arguments[0], ['*']);
    }
  }

  return taken;
};

/** The exported (not default) classes of a TS module that carry an Angular `@Component` decorator. */
export const exportedComponentClassesOf = (source: string): string[] =>
  sourceFileOf(source).statements.flatMap((statement) =>
    loadTypeScript().isClassDeclaration(statement) &&
    statement.name &&
    hasExportKeyword(statement) &&
    !hasDefaultKeyword(statement) &&
    (loadTypeScript().getDecorators(statement) ?? []).some(
      (decorator) =>
        loadTypeScript().isCallExpression(decorator.expression) &&
        loadTypeScript().isIdentifier(decorator.expression.expression) &&
        decorator.expression.expression.text === 'Component',
    )
      ? [statement.name.text]
      : [],
  );
