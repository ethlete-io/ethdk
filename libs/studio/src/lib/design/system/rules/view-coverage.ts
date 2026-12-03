import { existsSync, readdirSync, readFileSync } from 'fs';
import { dirname, join, relative, resolve } from 'path';
import { loadTypeScript, ts } from '../../lazy-typescript';
import { sourceFileOf as moduleFileOf } from '../../vite-paths';
import { ResolvedProduct } from '../resolve-product';
import { linkedComponentOf } from '../sketch/part-definition';
import { sourceFileOf } from '../ts-source';

const NAMED_VIEW_FILE = /-view\.component\.ts$/u;
const APP_SOURCE = /(?<!\.d|\.spec|\.test)\.ts$/u;

const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);

    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : filesUnder(path);

    return entry.isFile() ? [path] : [];
  });

const propertyNameOf = (node: ts.Node | undefined) =>
  node && (loadTypeScript().isIdentifier(node) || loadTypeScript().isStringLiteral(node)) ? node.text : undefined;

const componentOf = (node: ts.Expression | undefined) => {
  while (
    node &&
    (loadTypeScript().isAsExpression(node) ||
      loadTypeScript().isNonNullExpression(node) ||
      loadTypeScript().isParenthesizedExpression(node) ||
      loadTypeScript().isSatisfiesExpression(node) ||
      loadTypeScript().isTypeAssertionExpression(node))
  )
    node = node.expression;

  return node;
};

const targetsOf = (file: string) => {
  const source = readFileSync(file, 'utf8');
  const targets = new Set<string>();

  if (!/\b(?:open|loadComponent|component)\b/u.test(source)) return targets;

  const parsed = sourceFileOf(source);
  const imports = new Map<string, string>();
  const overlayFactories = new Set<string>();
  const overlayNamespaces = new Set<string>();
  const localClasses = new Set<string>();

  for (const statement of parsed.statements) {
    if (loadTypeScript().isClassDeclaration(statement) && statement.name) localClasses.add(statement.name.text);
    if (
      !loadTypeScript().isImportDeclaration(statement) ||
      !loadTypeScript().isStringLiteral(statement.moduleSpecifier)
    )
      continue;

    const specifier = statement.moduleSpecifier.text;
    const clause = statement.importClause;
    const bindings = clause?.namedBindings;

    if (clause?.name) imports.set(clause.name.text, specifier);
    if (bindings && loadTypeScript().isNamespaceImport(bindings)) {
      imports.set(bindings.name.text, specifier);
      if (specifier === '@ethlete/components') overlayNamespaces.add(bindings.name.text);
    }
    if (bindings && loadTypeScript().isNamedImports(bindings)) {
      for (const binding of bindings.elements) {
        imports.set(binding.name.text, specifier);
        if (
          specifier === '@ethlete/components' &&
          (binding.propertyName ?? binding.name).text === 'injectOverlayManager'
        )
          overlayFactories.add(binding.name.text);
      }
    }
  }

  const addModule = (specifier: string | undefined) => {
    if (!specifier?.startsWith('.')) return;

    const target = moduleFileOf(resolve(dirname(file), specifier.replace(/\.js$/u, '')));

    if (target) targets.add(target);
  };
  const addTarget = (expression: ts.Expression | undefined) => {
    const target = componentOf(expression);

    if (!target) return;
    if (loadTypeScript().isIdentifier(target)) {
      addModule(imports.get(target.text));
      if (localClasses.has(target.text)) targets.add(file);
    } else if (loadTypeScript().isPropertyAccessExpression(target) && loadTypeScript().isIdentifier(target.expression))
      addModule(imports.get(target.expression.text));
  };
  const isInjection = (expression: ts.Expression | undefined) => {
    if (!expression || !loadTypeScript().isCallExpression(expression)) return false;

    const callee = expression.expression;

    return (
      (loadTypeScript().isIdentifier(callee) && overlayFactories.has(callee.text)) ||
      (loadTypeScript().isPropertyAccessExpression(callee) &&
        callee.name.text === 'injectOverlayManager' &&
        loadTypeScript().isIdentifier(callee.expression) &&
        overlayNamespaces.has(callee.expression.text))
    );
  };
  const overlayVariables = new Set<string>();
  const overlayFields = new Set<string>();
  const calls: ts.CallExpression[] = [];
  const readLazyTarget = (node: ts.Node) => {
    if (loadTypeScript().isCallExpression(node) && node.expression.kind === loadTypeScript().SyntaxKind.ImportKeyword) {
      const specifier = node.arguments[0];

      if (specifier && loadTypeScript().isStringLiteralLike(specifier)) addModule(specifier.text);
    }
    if (loadTypeScript().isReturnStatement(node)) addTarget(node.expression);
    if (loadTypeScript().isArrowFunction(node) && !loadTypeScript().isBlock(node.body)) addTarget(node.body);

    loadTypeScript().forEachChild(node, readLazyTarget);
  };
  const visit = (node: ts.Node) => {
    if (
      loadTypeScript().isVariableDeclaration(node) &&
      loadTypeScript().isIdentifier(node.name) &&
      isInjection(node.initializer)
    )
      overlayVariables.add(node.name.text);
    if (
      loadTypeScript().isPropertyDeclaration(node) &&
      loadTypeScript().isIdentifier(node.name) &&
      isInjection(node.initializer)
    )
      overlayFields.add(node.name.text);
    if (loadTypeScript().isCallExpression(node)) calls.push(node);
    if (loadTypeScript().isPropertyAssignment(node)) {
      const name = propertyNameOf(node.name);

      if (name === 'loadComponent') readLazyTarget(node.initializer);
      if (
        name === 'component' &&
        (file.endsWith('.routes.ts') ||
          node.parent.properties.some((property) =>
            ['path', 'matcher'].some((key) => key === propertyNameOf(property.name)),
          ))
      )
        addTarget(node.initializer);
    }

    loadTypeScript().forEachChild(node, visit);
  };

  visit(parsed);

  for (const call of calls) {
    const callee = call.expression;

    if (!loadTypeScript().isPropertyAccessExpression(callee) || callee.name.text !== 'open') continue;

    const receiver = callee.expression;
    const overlay =
      isInjection(receiver) ||
      (loadTypeScript().isIdentifier(receiver) && overlayVariables.has(receiver.text)) ||
      (loadTypeScript().isPropertyAccessExpression(receiver) &&
        receiver.expression.kind === loadTypeScript().SyntaxKind.ThisKeyword &&
        overlayFields.has(receiver.name.text));

    if (!overlay) continue;

    const target = componentOf(call.arguments[0]);

    addTarget(target);
    if (!target || !loadTypeScript().isIdentifier(target) || imports.has(target.text)) continue;

    for (let owner: ts.Node = call.parent; owner !== parsed; owner = owner.parent) {
      if (
        !loadTypeScript().isArrowFunction(owner) ||
        !loadTypeScript().isVariableDeclaration(owner.parent) ||
        !loadTypeScript().isIdentifier(owner.parent.name)
      )
        continue;

      const index = owner.parameters.findIndex((parameter) => propertyNameOf(parameter.name) === target.text);

      if (index === -1) continue;

      const name = owner.parent.name.text;

      for (const caller of calls)
        if (loadTypeScript().isIdentifier(caller.expression) && caller.expression.text === name)
          addTarget(caller.arguments[index]);

      break;
    }
  }

  return targets;
};

export const uncoveredViewsOf = (product: ResolvedProduct): string[] => {
  const app = product.config.harness?.app;

  if (!app) return [];

  const checkout = resolve(product.configFile, '../../..');
  const src = resolve(checkout, app, 'src');

  if (!existsSync(src)) return [];

  const covered = new Set(product.parts.map((part) => linkedComponentOf(part.source)));
  const files = filesUnder(src).filter((file) => APP_SOURCE.test(file));
  const views = new Set(files.filter((file) => NAMED_VIEW_FILE.test(file)));

  for (const file of files) {
    for (const target of targetsOf(file)) views.add(target);
  }

  return [...views]
    .map((file) => relative(checkout, file))
    .filter((view) => !covered.has(view))
    .sort();
};

export const uncoveredViewsText = (product: string, views: string[]): string[] =>
  views.length === 0
    ? []
    : [
        `OPEN POINTS ${product} views: ${views.length} without a part that implements ${views.length === 1 ? 'it' : 'them'}`,
        ...views.map((view) => `  ${view}`),
      ];
