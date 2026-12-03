import { loadTypeScript, ts } from '../../lazy-typescript';
import { classifyImport } from '../imports';
import { partKeyOf } from '../resolve-product';
import { importsOf } from '../ts-source';

const IMPORTED = '\u0000';

const importedBindingsOf = (source: ts.SourceFile) =>
  new Set(
    source.statements.filter(loadTypeScript().isImportDeclaration).flatMap((declaration) => {
      const clause = declaration.importClause;
      const bindings = clause?.namedBindings;

      return [
        ...(clause?.name ? [clause.name.text] : []),
        ...(bindings && loadTypeScript().isNamespaceImport(bindings) ? [bindings.name.text] : []),
        ...(bindings && loadTypeScript().isNamedImports(bindings)
          ? bindings.elements.map((element) => element.name.text)
          : []),
      ];
    }),
  );

const rootOf = (node: ts.Expression): ts.Expression =>
  loadTypeScript().isPropertyAccessExpression(node) ? rootOf(node.expression) : node;

const tokensOf = (text: string) => {
  const scanner = loadTypeScript().createScanner(
    loadTypeScript().ScriptTarget.Latest,
    true,
    loadTypeScript().LanguageVariant.Standard,
    text,
  );
  const tokens: string[] = [];

  for (let kind = scanner.scan(); kind !== loadTypeScript().SyntaxKind.EndOfFileToken; kind = scanner.scan())
    tokens.push(scanner.getTokenText());

  return tokens;
};

/** The source without its import declarations, each use of an imported name (with its member access) as one token. */
const bodyOf = (text: string) => {
  const source = loadTypeScript().createSourceFile('part.ts', text, loadTypeScript().ScriptTarget.Latest, true);
  const imported = importedBindingsOf(source);
  const ranges: { start: number; end: number; with: string }[] = [];
  const visit = (node: ts.Node): void => {
    if (loadTypeScript().isImportDeclaration(node)) {
      ranges.push({ start: node.getStart(source), end: node.end, with: ' ' });

      return;
    }

    const root =
      loadTypeScript().isPropertyAccessExpression(node) || loadTypeScript().isIdentifier(node) ? rootOf(node) : null;

    if (
      root &&
      loadTypeScript().isIdentifier(root) &&
      imported.has(root.text) &&
      !(loadTypeScript().isPropertyAccessExpression(node.parent) && node.parent.expression === node) &&
      !(loadTypeScript().isPropertyAccessExpression(node.parent) && node.parent.name === node)
    ) {
      ranges.push({ start: node.getStart(source), end: node.end, with: ` ${IMPORTED} ` });

      return;
    }

    loadTypeScript().forEachChild(node, visit);
  };

  visit(source);

  const sorted = ranges.sort((a, b) => a.start - b.start);
  let body = '';
  let at = 0;

  for (const range of sorted) {
    body += `${text.slice(at, range.start)}${range.with}`;
    at = range.end;
  }

  return tokensOf(body + text.slice(at)).join(' ');
};

/** Whether `after` differs from `before` only in what it imports and how it spells the imported names it uses. */
export const changesOnlyImports = (before: string, after: string) => bodyOf(before) === bodyOf(after);

/** Whether a part source imports one of `targets` (`<layer>/<name>` keys). */
export const importsAnyOf = (source: string, targets: string[]) =>
  importsOf(source)
    .map(classifyImport)
    .some((imported) => imported.kind === 'part' && targets.includes(partKeyOf(imported)));
