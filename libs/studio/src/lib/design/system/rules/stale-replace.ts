import { loadTypeScript, ts } from '../../lazy-typescript';
import { classifyImport, folderModulesOf, partsReachedFrom } from '../imports';
import { Problem } from '../problem';
import { partKeyOf, ResolvedPart, ResolvedProduct } from '../resolve-product';

type Replace = { method: string; label: string; matches: (source: string) => boolean; start: number; end: number };

const REPLACE_METHODS = new Set(['replace', 'replaceAll']);

const matcherOf = (pattern: ts.Expression): Pick<Replace, 'label' | 'matches'> | null => {
  if (loadTypeScript().isStringLiteral(pattern) || loadTypeScript().isNoSubstitutionTemplateLiteral(pattern)) {
    const text = pattern.text;

    return { label: `'${text}'`, matches: (source) => source.includes(text) };
  }

  if (!loadTypeScript().isRegularExpressionLiteral(pattern)) return null;

  const slash = pattern.text.lastIndexOf('/');

  try {
    const body = pattern.text
      .slice(1, slash)
      .replace(/^\^/u, '')
      .replace(/(?<!\\)\$$/u, '');
    const regex = new RegExp(body, pattern.text.slice(slash + 1).replace(/[gy]/g, ''));

    return { label: pattern.text, matches: (source) => regex.test(source) };
    // eslint-disable-next-line ethlete/no-silent-catch-error -- a pattern that is no valid RegExp cannot go stale, null skips it
  } catch {
    return null;
  }
};

const DESIGN_SYSTEM = '@design-system';

const packageNamesOf = (file: ts.SourceFile) =>
  new Set(
    file.statements.filter(loadTypeScript().isImportDeclaration).flatMap((declaration) => {
      const specifier = loadTypeScript().isStringLiteral(declaration.moduleSpecifier)
        ? declaration.moduleSpecifier.text
        : '';
      const clause = declaration.importClause;
      const bindings = clause?.namedBindings;

      if (classifyImport(specifier).kind !== 'other' || specifier === DESIGN_SYSTEM) return [];

      return [
        ...(clause?.name ? [clause.name.text] : []),
        ...(bindings && loadTypeScript().isNamespaceImport(bindings) ? [bindings.name.text] : []),
        ...(bindings && loadTypeScript().isNamedImports(bindings)
          ? bindings.elements.map((element) => element.name.text)
          : []),
      ];
    }),
  );

const initializersOf = (file: ts.SourceFile) => {
  const initializers = new Map<string, ts.Expression>();
  const visit = (node: ts.Node) => {
    if (loadTypeScript().isVariableDeclaration(node) && loadTypeScript().isIdentifier(node.name) && node.initializer)
      initializers.set(node.name.text, node.initializer);
    loadTypeScript().forEachChild(node, visit);
  };

  visit(file);

  return initializers;
};

const parameterOf = (identifier: ts.Identifier) => {
  for (let scope: ts.Node | undefined = identifier.parent; scope; scope = scope.parent) {
    if (!loadTypeScript().isFunctionLike(scope)) continue;

    const index = scope.parameters.findIndex(
      (parameter) => loadTypeScript().isIdentifier(parameter.name) && parameter.name.text === identifier.text,
    );

    if (index === -1) continue;

    const owner = scope.parent;
    const name =
      loadTypeScript().isVariableDeclaration(owner) && loadTypeScript().isIdentifier(owner.name)
        ? owner.name.text
        : loadTypeScript().isFunctionDeclaration(scope)
          ? scope.name?.text
          : undefined;

    return { index, name };
  }

  return null;
};

const callsTo = (file: ts.SourceFile, name: string) => {
  const calls: ts.CallExpression[] = [];
  const visit = (node: ts.Node) => {
    if (
      loadTypeScript().isCallExpression(node) &&
      loadTypeScript().isIdentifier(node.expression) &&
      node.expression.text === name
    )
      calls.push(node);
    loadTypeScript().forEachChild(node, visit);
  };

  visit(file);

  return calls;
};

/** Whether `node` is markup a package draws: a call or member of a package import, directly, through a local const, or through a parameter some call passes such markup to. */
const comesFromPackage = (
  node: ts.Expression,
  context: { file: ts.SourceFile; packages: Set<string>; initializers: Map<string, ts.Expression>; seen: Set<string> },
): boolean => {
  if (
    loadTypeScript().isCallExpression(node) ||
    loadTypeScript().isPropertyAccessExpression(node) ||
    loadTypeScript().isParenthesizedExpression(node)
  )
    return comesFromPackage(node.expression, context);
  if (loadTypeScript().isConditionalExpression(node))
    return comesFromPackage(node.whenTrue, context) || comesFromPackage(node.whenFalse, context);
  if (loadTypeScript().isAsExpression(node) || loadTypeScript().isNonNullExpression(node))
    return comesFromPackage(node.expression, context);
  if (!loadTypeScript().isIdentifier(node)) return false;
  if (context.packages.has(node.text)) return true;

  const initializer = context.initializers.get(node.text);
  const parameter = initializer ? null : parameterOf(node);

  if (parameter?.name)
    return callsTo(context.file, parameter.name).some((call) => {
      const argument = call.arguments[parameter.index];

      return !!argument && comesFromPackage(argument, context);
    });

  if (!initializer || context.seen.has(node.text)) return false;

  return comesFromPackage(initializer, { ...context, seen: new Set([...context.seen, node.text]) });
};

const replacesOf = (source: string) => {
  const replaces: Replace[] = [];
  const file = loadTypeScript().createSourceFile('part.ts', source, loadTypeScript().ScriptTarget.Latest, true);
  const context = { file, packages: packageNamesOf(file), initializers: initializersOf(file), seen: new Set<string>() };
  const visit = (node: ts.Node) => {
    if (
      loadTypeScript().isCallExpression(node) &&
      loadTypeScript().isPropertyAccessExpression(node.expression) &&
      REPLACE_METHODS.has(node.expression.name.text) &&
      node.arguments[0] &&
      !comesFromPackage(node.expression.expression, context)
    ) {
      const matcher = matcherOf(node.arguments[0]);

      if (matcher && matcher.label.includes('<'))
        replaces.push({
          method: node.expression.name.text,
          start: node.arguments[0].getStart(),
          end: node.arguments[0].getEnd(),
          ...matcher,
        });
    }

    loadTypeScript().forEachChild(node, visit);
  };

  visit(file);

  return replaces.sort((a, b) => a.start - b.start);
};

const modulesOf = (part: ResolvedPart) => [{ file: part.file, source: part.source }, ...folderModulesOf(part)];

const withoutPatterns = (source: string) =>
  replacesOf(source)
    .reverse()
    .reduce((text, { start, end }) => text.slice(0, start) + text.slice(end), source);

/** A `.replace` or `.replaceAll` on markup that neither the part nor any part it uses draws, so it changes nothing. */
export const staleReplacesOf = (product: ResolvedProduct): Problem[] =>
  product.parts.flatMap((part) => {
    const own = modulesOf(part);
    const replaces = own.flatMap((module) => replacesOf(module.source).map((replace) => ({ module, replace })));

    if (replaces.length === 0) return [];

    const used = partsReachedFrom({ product, from: part });
    const sources = [...own, ...used.flatMap(modulesOf)].map((module) => withoutPatterns(module.source));
    const scope = `${partKeyOf(part)}${used.length > 0 ? ` or the parts it uses (${used.map(partKeyOf).join(', ')})` : ''}`;

    return replaces
      .filter(({ replace }) => !sources.some((source) => replace.matches(source)))
      .map(({ module, replace }) => ({
        rule: 'STALE-REPLACE',
        file: module.file,
        message: `${replace.method}(${replace.label}) matches no markup of ${scope}, so it changes nothing`,
      }));
  });
