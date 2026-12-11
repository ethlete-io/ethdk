import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { mergedNamesOf, namedPieceIn, partImportPathOf } from './merged-parts.mts';
import { baseOfProduct } from './sdk-base.mts';

const SDK_MODULE = '@ethlete/components';
const PART_ENTRY = 'direction.component.ts';

export type OverridePiece = { part: string; className: string; piece: string; importPath: string };

export const overridePiecesOf = (designRoot: string, product: string): OverridePiece[] => {
  const mergedFile = join(designRoot, product, 'merged.json');
  if (!existsSync(mergedFile)) return [];

  const merged = JSON.parse(readFileSync(mergedFile, 'utf8')) as Record<
    string,
    { override?: { className?: string } } | string | null
  >;

  return Object.entries(merged).flatMap(([part, entry]) => {
    const className = typeof entry === 'object' ? entry?.override?.className : undefined;
    const file = join(designRoot, product, part, PART_ENTRY);
    const piece = className && existsSync(file) ? namedPieceIn(file)?.name : undefined;

    return className && piece ? [{ part, className, piece, importPath: partImportPathOf(part) }] : [];
  });
};

export const directionSdkOf = (designRoot: string, product: string): false | OverridePiece[] =>
  baseOfProduct(designRoot, product) === 'sdk' && overridePiecesOf(designRoot, product);

type Edit = { start: number; end: number; text: string };

const applied = (text: string, edits: Edit[]) =>
  [...edits]
    .sort((a, b) => b.start - a.start)
    .reduce((out, { start, end, text: put }) => out.slice(0, start) + put + out.slice(end), text);

const lineEndAfter = (text: string, end: number) => (text[end] === '\n' ? end + 1 : end);

const withOverridePiece = (code: string, override: OverridePiece) => {
  const source = ts.createSourceFile('direction.component.ts', code, ts.ScriptTarget.Latest, true);
  const imports = source.statements.filter(ts.isImportDeclaration);
  const quote = (node: ts.ImportDeclaration) => node.moduleSpecifier.getText(source)[0] ?? "'";
  let local: string | undefined;
  const edits: Edit[] = [];

  for (const statement of imports) {
    const bindings = statement.importClause?.namedBindings;
    if (
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== SDK_MODULE ||
      statement.importClause?.isTypeOnly ||
      !bindings ||
      !ts.isNamedImports(bindings)
    )
      continue;

    const found = bindings.elements.find(
      (element) => (element.propertyName ?? element.name).text === override.className && !element.isTypeOnly,
    );
    if (!found) continue;

    local = found.name.text;
    const rest = bindings.elements.filter((element) => element !== found).map((element) => element.getText(source));
    const start = statement.getStart(source);
    edits.push(
      rest.length || statement.importClause?.name
        ? {
            start,
            end: statement.getEnd(),
            text: `import ${statement.importClause?.name ? `${statement.importClause.name.text}, ` : ''}{ ${rest.join(', ')} } from ${quote(statement)}${SDK_MODULE}${quote(statement)};`,
          }
        : { start, end: lineEndAfter(code, statement.getEnd()), text: '' },
    );
  }
  if (!local) return null;

  const importsPiece = imports.some(
    (statement) =>
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === override.importPath &&
      !!statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings) &&
      statement.importClause.namedBindings.elements.some((element) => element.name.text === override.piece),
  );
  const last = imports.at(-1);
  if (!importsPiece && last)
    edits.push({
      start: last.getEnd(),
      end: last.getEnd(),
      text: `\nimport { ${override.piece} } from ${quote(last)}${override.importPath}${quote(last)};`,
    });

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return;
    if (
      ts.isIdentifier(node) &&
      node.text === local &&
      !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) &&
      !(ts.isPropertyAssignment(node.parent) && node.parent.name === node)
    )
      edits.push({ start: node.getStart(source), end: node.getEnd(), text: override.piece });
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);

  return withoutDuplicateEntries(applied(code, edits), override.piece);
};

const withoutDuplicateEntries = (code: string, name: string) => {
  const source = ts.createSourceFile('direction.component.ts', code, ts.ScriptTarget.Latest, true);
  const edits: Edit[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isArrayLiteralExpression(node)) {
      const named = node.elements.filter((element) => ts.isIdentifier(element) && element.text === name);
      if (named.length > 1) {
        const seen = new Set<string>();
        const kept = node.elements.filter((element) => {
          const text = element.getText(source);
          if (ts.isIdentifier(element) && element.text === name && seen.has(text)) return false;
          seen.add(text);
          return true;
        });
        edits.push({
          start: node.getStart(source),
          end: node.getEnd(),
          text: `[${kept.map((element) => element.getText(source)).join(', ')}]`,
        });
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);

  return applied(code, edits);
};

export const withOverridePieces = (code: string, overrides: readonly OverridePiece[]) => {
  let changed = code;
  for (const override of overrides) changed = withOverridePiece(changed, override) ?? changed;

  return changed === code ? null : changed;
};

export const overrideUpdatesIn = (dir: string, overrides: readonly OverridePiece[]) =>
  !overrides.length || !existsSync(dir)
    ? []
    : readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        if (!entry.isFile() || !entry.name.endsWith('.ts')) return [];

        const path = join(dir, entry.name);
        const text = withOverridePieces(readFileSync(path, 'utf8'), overrides);

        return text === null ? [] : [{ path, text }];
      });

export const overrideUserUpdatesOf = (designRoot: string, product: string, overrides: readonly OverridePiece[]) =>
  mergedNamesOf(designRoot, product).flatMap(({ part }) =>
    overrideUpdatesIn(
      join(designRoot, product, part),
      overrides.filter((override) => override.part !== part),
    ),
  );
