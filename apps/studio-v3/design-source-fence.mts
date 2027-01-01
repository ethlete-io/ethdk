import {
  parseTemplate,
  tmplAstVisitAll,
  TmplAstRecursiveVisitor,
  type TmplAstElement,
  type TmplAstForLoopBlock,
  type TmplAstTextAttribute,
} from '@angular/compiler';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'postcss';
import ts from 'typescript';
import { sdkHostOf, sdkIconOf, sdkPartsOn, sdkStyles } from './electron/sdk-hosts.mjs';
import { dataReadsOf, dataSetIdsIn } from './electron/data-loops.mjs';
import { isOrderedFile, sourceTextMarkOf } from './electron/source-text-mark.mjs';
import {
  CONTENT_MARK,
  elementOwnClassesOf,
  OWN_CLASSES_ATTRIBUTE,
  templateOwnClassesOf,
} from './design-own-classes.mts';
import { withArrowReadLets } from './arrow-read-lets.mts';
import { DESIGN_MODULE } from './src/canvas/design-provided.ts';
import { freeAssetPathOf, withFrameLengthsOf } from './src/app/free-page.ts';
import { fsUrlOf } from './src/canvas/design-frame-urls.ts';
import { SOURCE_TEXT_ATTRIBUTE } from './src/app/source-text.ts';
import { SOURCE_PLACE_ATTRIBUTE, sourcePlaceTextOf } from './src/canvas/source-mark.ts';
import type { Alias, Plugin, Rollup } from 'vite';

type PluginContext = Rollup.PluginContext;

const DESIGN_DIR = '/.ethlete/design/';
const SCRIPT_KINDS: Record<string, ts.ScriptKind> = {
  '': ts.ScriptKind.JS,
  '.js': ts.ScriptKind.JS,
  '.mjs': ts.ScriptKind.JS,
  '.cjs': ts.ScriptKind.JS,
  '.jsx': ts.ScriptKind.JSX,
  '.ts': ts.ScriptKind.TS,
  '.mts': ts.ScriptKind.TS,
  '.cts': ts.ScriptKind.TS,
  '.tsx': ts.ScriptKind.TSX,
};

const scriptKindOf = (file: string) => SCRIPT_KINDS[posix.extname(file)];

const isScriptFile = (file: string) => scriptKindOf(file) !== undefined;

const PREVIOUS_FILES = /\/(?:pages|elements|components)\/[^/]+\/previous\//u;

/** True for a JS, TS, JSX, TSX or extensionless file in a design folder, also one kept in a `previous` folder. */
export const isDesignScript = (file: string) => file.includes(DESIGN_DIR) && isScriptFile(file);

/** True for a design script that a frame can draw: the modules the fence judges and Studio reloads by frame. */
export const isDesignModule = (file: string) => isDesignScript(file) && !PREVIOUS_FILES.test(file);

const ALLOWED_PACKAGES = new Set([
  '@angular/core',
  '@angular/common',
  '@angular/forms',
  '@angular/core/rxjs-interop',
  '@ethlete/components',
  '@ethlete/core',
  '@ethlete/types',
  'rxjs',
  'rxjs/operators',
]);

const BANNED_GLOBALS = new Set([
  'window',
  'self',
  'globalThis',
  'parent',
  'top',
  'opener',
  'frames',
  'frameElement',
  'document',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'caches',
  'cookieStore',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'BroadcastChannel',
  'postMessage',
  'importScripts',
  'eval',
  'Function',
  'require',
  'process',
  'navigator',
  'location',
  'open',
  'close',
  'Worker',
  'SharedWorker',
]);

const ALLOWED_PACKAGE_PREFIX = '@angular/cdk';

const BANNED_PROPERTIES = new Set(['defaultView', 'contentWindow', 'contentDocument', 'ownerDocument']);

const WINDOW_PROPERTIES = new Set(['parent', 'top', 'opener', 'frameElement']);

const productFolderOf = (file: string) => {
  const index = file.indexOf(DESIGN_DIR);

  if (index < 0) {
    return null;
  }

  const rest = file.slice(index + DESIGN_DIR.length);
  const product = rest.split('/')[0];

  return product ? file.slice(0, index + DESIGN_DIR.length) + product + '/' : null;
};

const STUDIO_DESIGN_FILE = fileURLToPath(new URL('./src/canvas/studio-design.ts', import.meta.url));

/** Whether design code may import from `specifier`. */
export const isAllowedPackage = (specifier: string) =>
  ALLOWED_PACKAGES.has(specifier) ||
  specifier === ALLOWED_PACKAGE_PREFIX ||
  (specifier.startsWith(`${ALLOWED_PACKAGE_PREFIX}/`) &&
    !/[?#]/u.test(specifier) &&
    specifier.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..'));

const importRefusalOf = (specifier: string, file: string, product: string | null) => {
  if (specifier === DESIGN_MODULE || isAllowedPackage(specifier)) {
    return null;
  }

  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/[?#]/.test(specifier)) {
    if (product && posix.resolve(posix.dirname(file), specifier).startsWith(product)) {
      return null;
    }
  }

  const allowed = [...ALLOWED_PACKAGES, ALLOWED_PACKAGE_PREFIX, `${ALLOWED_PACKAGE_PREFIX}/*`].join(', ');

  return `Import "${specifier}" ist nicht erlaubt (erlaubt: ${allowed} und Dateien im Produktordner).`;
};

const PRIVATE_PREFIX = 'ɵ';

const privateRefusalOf = (name: string) => `"${name}" ist Angular-intern und im Design-Code nicht erlaubt.`;

const SCHEMA_NAMES = new Set(['CUSTOM_ELEMENTS_SCHEMA', 'NO_ERRORS_SCHEMA']);

const schemaRefusalOf = (name: string) =>
  `"${name}" ist im Design-Code nicht erlaubt: ein unbekanntes Element muss als Fehler im Frame stehen.`;

const angularPrivateRefusalOf = (node: ts.ImportDeclaration | ts.ExportDeclaration) => {
  const clause = ts.isImportDeclaration(node) ? node.importClause : node.exportClause;
  const named = clause && ts.isImportClause(clause) ? clause.namedBindings : clause;

  if (named && (ts.isNamedImports(named) || ts.isNamedExports(named))) {
    for (const element of named.elements) {
      for (const name of [element.propertyName, element.name]) {
        if (name && (ts.isIdentifier(name) || ts.isStringLiteral(name)) && name.text.startsWith(PRIVATE_PREFIX)) {
          return privateRefusalOf(name.text);
        }

        if (name && (ts.isIdentifier(name) || ts.isStringLiteral(name)) && SCHEMA_NAMES.has(name.text)) {
          return schemaRefusalOf(name.text);
        }
      }
    }
  }

  const specifier = node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : '';

  if (!specifier.startsWith('@angular/')) {
    return null;
  }

  if (ts.isExportDeclaration(node) && (!named || ts.isNamespaceExport(named))) {
    return `"export *" aus "${specifier}" ist nicht erlaubt: nur benannte Exporte.`;
  }

  if (ts.isImportDeclaration(node) && (clause as ts.ImportClause | undefined)?.name) {
    return `Ein Default-Import aus "${specifier}" ist nicht erlaubt: nur benannte Importe.`;
  }

  if (named && ts.isNamespaceImport(named)) {
    return `Ein Namensraum-Import aus "${specifier}" ist nicht erlaubt: nur benannte Importe.`;
  }

  return null;
};

const checkerOf = (source: ts.SourceFile) => {
  const host: ts.CompilerHost = {
    getSourceFile: (name) => (name === source.fileName ? source : undefined),
    getDefaultLibFileName: () => 'lib.d.ts',
    writeFile: () => undefined,
    getCurrentDirectory: () => '/',
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists: (name) => name === source.fileName,
    readFile: () => undefined,
  };
  const options: ts.CompilerOptions = { noLib: true, noResolve: true, types: [], allowJs: true };

  return ts.createProgram([source.fileName], options, host).getTypeChecker();
};

const isRuntimeDeclaration = (declaration: ts.Node): boolean => {
  for (let node: ts.Node | undefined = declaration; node; node = node.parent) {
    if (ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword)) {
      return false;
    }
  }

  return true;
};

const isNameOnly = (node: ts.Identifier) => {
  const parent = node.parent as ts.Node & { name?: ts.Node; propertyName?: ts.Node };

  if (ts.isShorthandPropertyAssignment(parent)) {
    return false;
  }

  return parent.name === node || parent.propertyName === node || ts.isLabeledStatement(parent);
};

const propertyNameOf = (node: ts.Node): string | null => {
  if (ts.isPropertyAccessExpression(node)) {
    return node.name.text;
  }

  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
    return node.argumentExpression.text;
  }

  return null;
};

const keyOf = (name: ts.Node | undefined): string | null => {
  if (!name) {
    return null;
  }

  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }

  return ts.isComputedPropertyName(name) ? keyOf(name.expression) : null;
};

const destructuredKeyOf = (element: ts.Node) => {
  if (ts.isBindingElement(element)) {
    return keyOf(element.propertyName ?? element.name);
  }

  return ts.isPropertyAssignment(element) || ts.isShorthandPropertyAssignment(element) ? keyOf(element.name) : null;
};

const assignedValueOf = (pattern: ts.ObjectBindingPattern | ts.ObjectLiteralExpression) => {
  const parent = pattern.parent;

  if (ts.isVariableDeclaration(parent) || ts.isParameter(parent)) {
    return parent.initializer;
  }

  return ts.isBinaryExpression(parent) && parent.left === pattern ? parent.right : undefined;
};

const isAssignmentTarget = (node: ts.Node): boolean => {
  const parent = node.parent;

  if (ts.isParenthesizedExpression(parent) || ts.isArrayLiteralExpression(parent) || ts.isSpreadElement(parent)) {
    return isAssignmentTarget(parent);
  }

  if ((ts.isPropertyAssignment(parent) && parent.initializer === node) || ts.isSpreadAssignment(parent)) {
    return isAssignmentTarget(parent.parent);
  }

  if (ts.isBinaryExpression(parent)) {
    return parent.left === node && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken;
  }

  return (ts.isForOfStatement(parent) || ts.isForInStatement(parent)) && parent.initializer === node;
};

const realPathOf = (path: string) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

export const isInsideProduct = (path: string, product: string) =>
  realPathOf(path).startsWith(`${realPathOf(product.replace(/\/+$/u, ''))}/`);

const STUDIO_ROOT = fileURLToPath(new URL('.', import.meta.url));
const WORKSPACE_MODULES = fileURLToPath(new URL('../../node_modules', import.meta.url)).replace(/\/+$/u, '');

const linkedPackagesOf = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;

    if (entry.name.startsWith('@') && entry.isDirectory()) {
      return linkedPackagesOf(path);
    }

    return entry.isSymbolicLink() ? [realPathOf(path)] : [];
  });

let workspacePackageRoots: string[] | null = null;

/** True when the real path of a file lies in the workspace node_modules or in a package linked there. */
export const isWorkspacePackageFile = (path: string) => {
  workspacePackageRoots ??= [realPathOf(WORKSPACE_MODULES), ...linkedPackagesOf(WORKSPACE_MODULES)];
  const real = realPathOf(path);

  return workspacePackageRoots.some((root) => real.startsWith(`${root}/`));
};

const LINK_TAG = /<link\b/iu;
const LINK_REFUSAL = 'Ein <link> im Template ist nicht erlaubt: Stylesheets kommen per styleUrl aus dem Produktordner.';
const RESOURCE_KEYS = new Set(['template', 'templateUrl', 'styleUrl', 'styleUrls']);
const CSS_IMPORT_URL = /^\s*(?:url\(\s*)?(['"]?)([^'")\s]+)\1/u;

const outsideRefusalOf = (url: string) => `"${url}" zeigt aus dem Produktordner heraus.`;

const PACKAGE_NAME = /^(?:@[\w.-]+\/)?[\w.-]+/u;

const isWorkspacePackageImport = (url: string) => {
  const name = PACKAGE_NAME.exec(url)?.[0];

  if (!name || /[?#:\\]/u.test(url) || url.split('/').some((segment) => segment === '' || /^\.\.?$/u.test(segment))) {
    return false;
  }

  for (let dir = STUDIO_ROOT.replace(/\/+$/u, ''); ; dir = posix.dirname(dir)) {
    const manifest = `${dir}/node_modules/${name}/package.json`;

    if (existsSync(manifest)) {
      return isWorkspacePackageFile(manifest);
    }

    if (dir === '/') {
      return false;
    }
  }
};

// Vite lists user aliases before its own `@vite/client` and `@vite/env` aliases and stops at the first match.
const BARE_SPECIFIER = /^(?!@vite\/)(?:@[\w-][\w.-]*\/)?[\w-][\w.-]*(?:\/.*)?$/u;

const designPackageResolver = function (this: PluginContext, source: string, importer: string | undefined) {
  const importerPath = importer?.split('?')[0];

  if (!importerPath?.includes(DESIGN_DIR) || !importerPath.endsWith('.css')) {
    return null;
  }

  return this.resolve(source, `${STUDIO_ROOT}index.html`, { skipSelf: true });
};

/** Vite alias entry that resolves a bare `@import` in a design stylesheet from the Studio workspace, never from the project. */
export const designPackageAlias: Alias = {
  find: BARE_SPECIFIER,
  replacement: '$&',
  // Workaround: Vite resolves a CSS `@import` with only its alias and resolve plugins (`createIdResolver`), so an
  // alias `customResolver` is the one importer-aware hook there; its type wrongly forbids an async result.
  customResolver: designPackageResolver as unknown as Alias['customResolver'],
};

const stylesheetRefusalOf = (file: string, product: string, seen: Set<string>): string | null => {
  if (!isInsideProduct(file, product)) {
    return outsideRefusalOf(file);
  }

  if (seen.has(file)) {
    return null;
  }

  seen.add(file);
  let imports: string[];

  try {
    imports = [];
    parse(readFileSync(file, 'utf8')).walkAtRules(/^import$/iu, (rule) => {
      imports.push(rule.params);
    });
  } catch {
    return null;
  }

  for (const params of imports) {
    const url = CSS_IMPORT_URL.exec(params)?.[2] ?? params;

    if (!url.startsWith('./') && !url.startsWith('../')) {
      if (isWorkspacePackageImport(url)) {
        continue;
      }

      return `CSS-@import "${url}" ist nicht erlaubt (erlaubt: relative Dateien im Produktordner und Pakete aus dem Studio-Arbeitsbereich).`;
    }

    const refusal = stylesheetRefusalOf(posix.resolve(posix.dirname(file), url), product, seen);

    if (refusal) {
      return refusal;
    }
  }

  return null;
};

const templateFileRefusalOf = (file: string, product: string) => {
  if (!isInsideProduct(file, product)) {
    return outsideRefusalOf(file);
  }

  try {
    return LINK_TAG.test(readFileSync(file, 'utf8')) ? LINK_REFUSAL : null;
  } catch {
    return null;
  }
};

const literalOf = (node: ts.Expression) =>
  ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : null;

const componentNamesOf = (source: ts.SourceFile) => {
  const names = new Set<string>();
  const namespaces = new Set<string>();

  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      (statement.moduleSpecifier as ts.StringLiteral).text !== '@angular/core' ||
      !statement.importClause?.namedBindings
    ) {
      continue;
    }

    const bindings = statement.importClause.namedBindings;

    if (ts.isNamespaceImport(bindings)) {
      namespaces.add(bindings.name.text);
      continue;
    }

    for (const element of bindings.elements) {
      if ((element.propertyName ?? element.name).text === 'Component') {
        names.add(element.name.text);
      }
    }
  }

  return { names, namespaces };
};

const resourceRefusalOf = (key: string, value: ts.Expression, file: string, product: string | null) => {
  if (key === 'template') {
    const template = literalOf(value);

    if (template === null) {
      return 'template braucht einen festen Text.';
    }

    return LINK_TAG.test(template) ? LINK_REFUSAL : null;
  }

  const values = key === 'styleUrls' && ts.isArrayLiteralExpression(value) ? [...value.elements] : [value];
  const urls = values.map((element) => (ts.isExpression(element) ? literalOf(element) : null));

  if ((key === 'styleUrls') !== ts.isArrayLiteralExpression(value) || urls.includes(null)) {
    return `${key} braucht feste Pfade.`;
  }

  for (const url of urls as string[]) {
    const path = posix.resolve(posix.dirname(file), url);

    if (!product) {
      return outsideRefusalOf(url);
    }

    const refusal =
      key === 'templateUrl' ? templateFileRefusalOf(path, product) : stylesheetRefusalOf(path, product, new Set());

    if (refusal) {
      return refusal;
    }
  }

  return null;
};

const componentRefusalOf = (call: ts.CallExpression, file: string, product: string | null) => {
  const [config] = call.arguments;

  if (call.arguments.length !== 1 || !config || !ts.isObjectLiteralExpression(config)) {
    return { node: call as ts.Node, text: '@Component braucht genau ein Objekt-Literal.' };
  }

  for (const property of config.properties) {
    const key = ts.isSpreadAssignment(property) ? null : keyOf(property.name);

    if (key === null) {
      return { node: property as ts.Node, text: 'In @Component sind nur Eigenschaften mit festem Namen erlaubt.' };
    }

    if (key === 'schemas') {
      return {
        node: property as ts.Node,
        text: 'schemas ist in @Component nicht erlaubt: ein unbekanntes Element muss als Fehler im Frame stehen.',
      };
    }

    if (!RESOURCE_KEYS.has(key)) {
      continue;
    }

    const text = ts.isPropertyAssignment(property)
      ? resourceRefusalOf(key, property.initializer, file, product)
      : `${key} braucht einen festen Wert.`;

    if (text) {
      return { node: property as ts.Node, text };
    }
  }

  return null;
};

/** The German refusal messages for design code that imports or touches something outside the Canvas fence, one per rule it breaks. */
export function designSourceRefusalsOf(
  code: string,
  file: string,
  product: string | null = productFolderOf(file),
): string[] {
  const kind = scriptKindOf(file) ?? ts.ScriptKind.TS;
  const fileName = posix.extname(file) ? file : `${file}.js`;
  const source = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, kind);
  const checker = checkerOf(source);
  const component = componentNamesOf(source);

  const isComponentDecorator = (callee: ts.Expression) =>
    (ts.isIdentifier(callee) && component.names.has(callee.text)) ||
    (ts.isPropertyAccessExpression(callee) &&
      callee.name.text === 'Component' &&
      ts.isIdentifier(callee.expression) &&
      component.namespaces.has(callee.expression.text));
  const lines = new Map<string, Set<number>>();

  const refuse = (node: ts.Node, text: string) => {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

    lines.set(text, (lines.get(text) ?? new Set()).add(line));
  };

  const isGlobalReference = (node: ts.Identifier) => {
    const symbol = ts.isShorthandPropertyAssignment(node.parent)
      ? checker.getShorthandAssignmentValueSymbol(node.parent)
      : checker.getSymbolAtLocation(node);

    return !symbol?.declarations?.some(isRuntimeDeclaration);
  };

  const isBannedGlobal = (node: ts.Node) =>
    ts.isIdentifier(node) && BANNED_GLOBALS.has(node.text) && isGlobalReference(node);

  const isEventView = (node: ts.Node) =>
    propertyNameOf(node) === 'view' &&
    (node as ts.PropertyAccessExpression | ts.ElementAccessExpression).expression.kind !== ts.SyntaxKind.ThisKeyword;

  const isWindowLike = (node: ts.Node): boolean =>
    isBannedGlobal(node) || propertyNameOf(node) === 'defaultView' || isEventView(node);

  /** What stands before the window that `node` reads only `matchMedia` of, null for the global window or document itself; undefined for any other node. */
  const mediaQueryBaseOf = (node: ts.Node): ts.Expression | null | undefined => {
    if (propertyNameOf(node) !== 'matchMedia') return undefined;
    let base = (node as ts.PropertyAccessExpression | ts.ElementAccessExpression).expression;
    if (isBannedGlobal(base)) return null;
    if (propertyNameOf(base) !== 'defaultView') return undefined;
    base = (base as ts.PropertyAccessExpression | ts.ElementAccessExpression).expression;
    if (propertyNameOf(base) === 'ownerDocument')
      base = (base as ts.PropertyAccessExpression | ts.ElementAccessExpression).expression;

    return isBannedGlobal(base) ? null : base;
  };

  const isRefusedProperty = (property: string, receiver: ts.Node | undefined) =>
    BANNED_PROPERTIES.has(property) ||
    (receiver !== undefined &&
      ((WINDOW_PROPERTIES.has(property) && isWindowLike(receiver)) ||
        (BANNED_GLOBALS.has(property) && isEventView(receiver))));

  const visit = (node: ts.Node) => {
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
      return;
    }

    if (ts.isExpressionWithTypeArguments(node)) {
      if (ts.isHeritageClause(node.parent) && node.parent.token === ts.SyntaxKind.ImplementsKeyword) {
        return;
      }

      visit(node.expression);

      return;
    }

    if (ts.isTypeNode(node)) {
      return;
    }

    if (
      (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly) ||
      (ts.isExportDeclaration(node) && node.isTypeOnly)
    ) {
      return;
    }

    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const text = angularPrivateRefusalOf(node);

      if (text) {
        refuse(node, text);

        return;
      }
    }

    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      const specifier = (node.moduleSpecifier as ts.StringLiteral).text;
      const text = importRefusalOf(specifier, file, product);

      if (text) {
        refuse(node, text);
      }

      return;
    }

    if (ts.isImportEqualsDeclaration(node)) {
      refuse(node, 'import = require ist im Design-Code nicht erlaubt.');

      return;
    }

    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      refuse(node, 'Dynamisches import() ist im Design-Code nicht erlaubt.');

      return;
    }

    if (ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword) {
      refuse(node, '"import.meta" ist im Design-Code nicht erlaubt.');

      return;
    }

    if (
      ts.isDecorator(node) &&
      ts.isCallExpression(node.expression) &&
      isComponentDecorator(node.expression.expression)
    ) {
      const found = componentRefusalOf(node.expression, file, product);

      if (found) {
        refuse(found.node, found.text);

        return;
      }
    }

    const mediaQueryBase = mediaQueryBaseOf(node);

    if (mediaQueryBase !== undefined) {
      if (mediaQueryBase) visit(mediaQueryBase);

      return;
    }

    const property = propertyNameOf(node);

    if (property !== null && SCHEMA_NAMES.has(property)) {
      refuse(node, schemaRefusalOf(property));

      return;
    }

    if (property?.startsWith(PRIVATE_PREFIX)) {
      refuse(node, privateRefusalOf(property));

      return;
    }

    if (property !== null) {
      const object = (node as ts.PropertyAccessExpression | ts.ElementAccessExpression).expression;

      if (isRefusedProperty(property, object)) {
        refuse(node, `"${property}" ist im Design-Code nicht erlaubt.`);

        return;
      }
    }

    if (ts.isObjectBindingPattern(node) || (ts.isObjectLiteralExpression(node) && isAssignmentTarget(node))) {
      const value = assignedValueOf(node);
      const elements: readonly ts.Node[] = ts.isObjectBindingPattern(node) ? node.elements : node.properties;

      for (const element of elements) {
        const key = destructuredKeyOf(element);

        if (key?.startsWith(PRIVATE_PREFIX)) {
          refuse(element, privateRefusalOf(key));

          return;
        }

        if (key !== null && isRefusedProperty(key, value)) {
          refuse(element, `"${key}" ist im Design-Code nicht erlaubt.`);

          return;
        }
      }
    }

    if (ts.isIdentifier(node) && isBannedGlobal(node) && !isNameOnly(node)) {
      refuse(node, `"${node.text}" ist im Design-Code nicht erlaubt.`);

      return;
    }

    ts.forEachChild(node, visit);
  };

  visit(source);

  return [...lines].map(([text, at]) => `Studio lehnt diesen Design-Code ab (Zeile ${[...at].join(', ')}): ${text}`);
}

/** The first of `designSourceRefusalsOf`, otherwise null. */
export const designSourceRefusalOf = (code: string, file: string, product?: string | null) =>
  designSourceRefusalsOf(code, file, product)[0] ?? null;

const REFUSED_MODULE = '\0studio-design-refused:';

/** Vite plugin that replaces a design source with a throwing module when it breaks the fence; it runs before the Angular plugin, so it judges the source Vite loaded, and it refuses a design path whose real path leaves its product folder. */
export function designSourceFence(): Plugin {
  const realProducts = new Map<string, string>();
  const productOfModule = (id: string) => realProducts.get(id) ?? productFolderOf(id);

  const lexicalOf = (source: string, importer: string | undefined) => {
    if (source.startsWith('/@fs/')) {
      const path = source.slice('/@fs'.length).split('?')[0] ?? '';
      const product = productFolderOf(path);

      return product ? { path, product } : null;
    }

    const importerPath = importer?.split('?')[0];
    const product =
      importerPath && (source.startsWith('./') || source.startsWith('../')) && productOfModule(importerPath);

    return product ? { path: posix.resolve(posix.dirname(importerPath), source), product } : null;
  };

  return {
    name: 'studio-design-source-fence',
    enforce: 'pre',
    resolveId: {
      order: 'pre',
      async handler(source, importer, options) {
        const importerPath = importer?.split('?')[0];

        if (
          source === DESIGN_MODULE &&
          importerPath &&
          (isDesignModule(importerPath) || realProducts.has(importerPath))
        ) {
          return STUDIO_DESIGN_FILE;
        }

        if (
          importerPath &&
          (isDesignModule(importerPath) || realProducts.has(importerPath)) &&
          isAllowedPackage(source)
        ) {
          const pinned = await this.resolve(source, `${STUDIO_ROOT}index.html`, { ...options, skipSelf: true });

          if (pinned && !pinned.external && !isWorkspacePackageFile(pinned.id.split('?')[0] ?? pinned.id)) {
            const message = `Studio lehnt diesen Design-Code ab: Paket "${source}" liegt nicht im Studio-Arbeitsbereich.`;

            return `${REFUSED_MODULE}${encodeURIComponent(message)}`;
          }

          return pinned;
        }

        const lexical = lexicalOf(source, importer);

        if (!lexical) {
          return undefined;
        }

        const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });

        if (!resolved || resolved.external || resolved.id.startsWith('\0')) {
          return resolved;
        }

        const file = resolved.id.split('?')[0] ?? resolved.id;
        const product = `${realPathOf(lexical.product)}/`;

        if (!realPathOf(file).startsWith(product)) {
          const message = `Studio lehnt diesen Design-Code ab: "${lexical.path}" zeigt aus dem Produktordner heraus.`;

          return `${REFUSED_MODULE}${encodeURIComponent(message)}`;
        }

        if (!productFolderOf(file) && isScriptFile(file)) {
          realProducts.set(file, product);
        }

        return resolved;
      },
    },
    load(id) {
      return id.startsWith(REFUSED_MODULE)
        ? `throw new Error(${JSON.stringify(decodeURIComponent(id.slice(REFUSED_MODULE.length)))});\n`
        : undefined;
    },
    transform: {
      order: 'pre',
      handler(code, id) {
        const path = id.split('?')[0] ?? id;
        const product = realProducts.get(path);

        if (!product && !isDesignModule(path)) {
          return undefined;
        }

        const message = designSourceRefusalOf(code, path, product ?? productFolderOf(path));

        return message ? { code: `throw new Error(${JSON.stringify(message)});\n`, map: null } : undefined;
      },
    },
  };
}

const SCRIPT_URL = /^\s*(?:javascript|vbscript|data\s*:\s*text\/html)/iu;
const ASSET_ATTRIBUTES = new Set(['src', 'poster', 'srcset']);
const URL_REF = /(url\(\s*)(["']?)(.*?)\2(\s*\))/giu;

const assetUrlOf = (ref: string, product: string) => {
  const path = freeAssetPathOf(ref);

  return path ? `${fsUrlOf(product + path)}${/#.*$/u.exec(ref)?.[0] ?? ''}` : ref;
};

const srcsetAssetsOf = (value: string, product: string) => {
  let out = '';
  let rest = value;
  while (rest) {
    const [lead = ''] = /^[\s,]*/u.exec(rest) ?? [];
    const [url = ''] = /^\S*/u.exec(rest.slice(lead.length)) ?? [];
    const ref = url.replace(/,+$/u, '');
    const [descriptor = ''] = ref === url ? (/^[^,]*/u.exec(rest.slice(lead.length + url.length)) ?? []) : [];
    out += `${lead}${assetUrlOf(ref, product)}${url.slice(ref.length)}${descriptor}`;
    rest = rest.slice(lead.length + url.length + descriptor.length);
  }

  return out;
};

const ATTRIBUTE_ENTITIES: Record<string, string> = { '&': '&amp;', '"': '&quot;', "'": '&#39;' };

const attributeTextOf = (value: string, quote: string) => {
  const delimiter = quote === "'" ? "'" : '"';
  const text = value.replace(new RegExp(`[&${delimiter}]`, 'gu'), (char) => ATTRIBUTE_ENTITIES[char] ?? char);

  return quote === delimiter ? text : `"${text}"`;
};

type TemplateEdit = { from: number; to: number; text: string };

const rewrittenValueOf = (name: string, value: string, product: string) => {
  if (name === 'srcset') return srcsetAssetsOf(value, product);
  if (name === 'style') {
    return withFrameLengthsOf(value).replace(
      URL_REF,
      (...[, open, quote, ref, close]: string[]) => `${open}${quote}${assetUrlOf(ref ?? '', product)}${quote}${close}`,
    );
  }

  return value.trim() === value ? assetUrlOf(value, product) : value;
};

const attributeEditOf = (attribute: TmplAstTextAttribute, product: string, content: string): TemplateEdit | null => {
  const { sourceSpan, valueSpan, name, value } = attribute;
  if (/^on/iu.test(name) || name === 'srcdoc' || SCRIPT_URL.test(value)) {
    return { from: sourceSpan.start.offset, to: sourceSpan.end.offset, text: '' };
  }
  if (!valueSpan || !(ASSET_ATTRIBUTES.has(name.toLowerCase()) || name.toLowerCase() === 'style')) return null;
  const rewritten = rewrittenValueOf(name.toLowerCase(), value, product);

  return rewritten === value
    ? null
    : {
        from: valueSpan.start.offset,
        to: valueSpan.end.offset,
        text: attributeTextOf(rewritten, content[valueSpan.start.offset - 1] ?? ''),
      };
};

const OPEN_TAG = /^<[^\s/>]+/u;

const LAYOUT_ROUND_DIR = /^layouts-round-[1-9]\d*$/u;

const SECTION_ROUND_FILE = /\/(?:pages|components)\/[^/]+\/(?!layouts-round-)[a-z0-9-]+-round-[1-9]\d*\/[^/]+$/u;
const BAUSTEIN_FILE = /\/\.ethlete\/design\/[^/]+\/(?:elements|components)\/([^/]+)\/\1\.(?:html|css)$/u;
const DRAWING_FILE = /\/\.ethlete\/design\/[^/]+\/(?:elements|components)\/[^/]+\/drawings\/([a-z0-9-]+)\/\1\.html$/u;

/** Whether `file` is a free page's own template or stylesheet: a layout round's `<id>.html`/`<id>.css`, a page folder's `page.html`/`page.css`, a Baustein's `<id>.html`/`<id>.css` or its `drawings/<id>/<id>.html`. */
export const isFreePageFile = (file: string) => {
  const ext = posix.extname(file);

  return (
    (ext === '.html' || ext === '.css') &&
    !file.endsWith(`.component${ext}`) &&
    (BAUSTEIN_FILE.test(file) ||
      DRAWING_FILE.test(file) ||
      SECTION_ROUND_FILE.test(file) ||
      LAYOUT_ROUND_DIR.test(posix.basename(posix.dirname(file))) ||
      (posix.basename(file) === `page${ext}` && posix.basename(posix.dirname(posix.dirname(file))) === 'pages'))
  );
};

/** A design template with static event-handler attributes and script URLs dropped, and product `assets/` paths in `src`, `poster` and `srcset` as their `/@fs` URLs; bound attributes stay with Angular's sanitizer. A free page template (a layout round's `<id>.html` or a page folder's `page.html`) marks each of its own elements `data-free-el`, elements the SDK styles excluded, so Studio's preflight and utilities never reach them. An element lists its classes that the stylesheet beside the template declares, so the product's utility of that name stays off it. */
function designTemplateMarkupOf(content: string, file: string, product: string) {
  const { nodes, errors } = parseTemplate(content, file, { preserveWhitespaces: true });

  if (errors?.length) {
    return content;
  }

  const own = templateOwnClassesOf(file);
  let isInContent = false;
  const edits: TemplateEdit[] = [];
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      override visitElement(element: TmplAstElement) {
        const wasInContent = isInContent;
        isInContent ||= element.attributes.some(({ name }) => name === CONTENT_MARK);
        for (const attribute of element.attributes) {
          const edit = attributeEditOf(attribute, product, content);
          if (edit) edits.push(edit);
        }
        const start = element.startSourceSpan.start.offset;
        const tag = OPEN_TAG.exec(content.slice(start));
        const names = elementOwnClassesOf(element, isInContent ? own.content : own.frame);
        const text = [
          isFreePageFile(file) && !sdkStyles(element) ? ' data-free-el' : '',
          names.length
            ? ` ${OWN_CLASSES_ATTRIBUTE}="${names.join(' ').replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"`
            : '',
        ].join('');
        if (tag && text) edits.push({ from: start + tag[0].length, to: start + tag[0].length, text });
        super.visitElement(element);
        isInContent = wasInContent;
      }
    })(),
    nodes,
  );

  return edits
    .sort((a, b) => b.from - a.from)
    .reduce((text, edit) => text.slice(0, edit.from) + edit.text + text.slice(edit.to), content);
}

const PLACES_BAUSTEIN = /^studio-(?:element|component)-/u;

/** `content` as the canvas needs it: `data-set` and `data-list` (which `@for` of this template) on the outermost elements of each row a `@for` shows of a data set, and on each SDK host `data-sdk` with the name it is written with, plus the empty `data-part-id` the canvas css knows an SDK part by and `data-sdk-directive` where only directives stand on a plain element. SDK hosts and the elements that place a Baustein also carry their place in `file`; in a file whose order Studio writes every html element does, with the mark of the text it counts in. */
function canvasMarkupOf(content: string, product: string, file: string) {
  const { nodes, errors } = parseTemplate(content, 'canvas.html', { preserveWhitespaces: true });
  if (errors?.length) return content;
  const stamps = dataReadsOf(content, dataSetIdsIn(product, file)).loops.flatMap(({ set, elements }, list) =>
    elements.map((element: TmplAstElement) => ({ element, text: ` data-set="${set}" data-list="${list}"` })),
  );
  const path = file.slice(product.length);
  const isOrdered = isOrderedFile(path);
  const textMark = isOrdered ? sourceTextMarkOf(content) : '';
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      private loop: number | undefined;

      override visitForLoopBlock(block: TmplAstForLoopBlock) {
        const outer = this.loop;
        this.loop = block.sourceSpan.start.offset;
        tmplAstVisitAll(this, block.children);
        this.loop = outer;
        if (block.empty) block.empty.visit(this);
      }

      override visitElement(element: TmplAstElement) {
        const slotted = sdkIconOf(element);
        if (slotted) {
          stamps.push({ element: slotted.icon, text: ` ngProjectAs="${slotted.slot}"` });
          if (slotted.hostAttribute) stamps.push({ element, text: ` ${slotted.hostAttribute}` });
        }
        const host = sdkHostOf(element);
        if (host) {
          const directive = sdkPartsOn(element).parts.length ? '' : ' data-sdk-directive';
          stamps.push({ element, text: ` data-part-id="" data-sdk="${host.name}"${directive}` });
        }
        const isPlain = element.name !== 'ng-container' && !element.name.startsWith(':');
        if (host || element.attributes.some(({ name }) => PLACES_BAUSTEIN.test(name)) || (isOrdered && isPlain)) {
          const at = sourcePlaceTextOf({ file: path, offset: element.sourceSpan.start.offset });
          const mark = isOrdered ? ` ${SOURCE_TEXT_ATTRIBUTE}="${textMark}"` : '';
          stamps.push({ element, text: ` ${SOURCE_PLACE_ATTRIBUTE}="${at}"${mark}` });
        }
        const loop = this.loop;
        if (element.name !== 'ng-container' && loop !== undefined) {
          stamps.push({ element, text: ` [attr.data-outline-loop]="'${loop}:' + $index"` });
          this.loop = undefined;
        }
        super.visitElement(element);
        this.loop = loop;
      }
    })(),
    nodes,
  );

  return stamps
    .map(({ element: { startSourceSpan }, text }) => ({
      at: startSourceSpan.start.offset + (OPEN_TAG.exec(startSourceSpan.toString())?.[0].length ?? 0),
      text,
    }))
    .sort((a, b) => b.at - a.at)
    .reduce((markup, { at, text }) => markup.slice(0, at) + text + markup.slice(at), content);
}

/** Angular `templateTransform` that refuses a design template whose real path leaves its product, or that links a stylesheet. */
export function designTemplateTransform(content: string, file: string) {
  const product = productFolderOf(file);

  if (!product) {
    return content;
  }

  if (!isInsideProduct(file, product)) {
    throw new Error(`Studio lehnt dieses Design-Template ab: "${file}" zeigt aus dem Produktordner heraus.`);
  }

  if (LINK_TAG.test(content)) {
    throw new Error(`Studio lehnt dieses Design-Template ab: ${LINK_REFUSAL}`);
  }

  // Workaround: the compiler answers no hot update for an empty template (@oxc-angular/vite 0.0.46,
  // `compileComponentHmrUpdate`), so the canvas would keep the old content.
  return withArrowReadLets(designTemplateMarkupOf(canvasMarkupOf(content, product, file), file, product)) || '\n';
}
