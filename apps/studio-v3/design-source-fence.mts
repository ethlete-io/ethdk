import { posix } from 'node:path';
import ts from 'typescript';
import type { Plugin } from 'vite';

const DESIGN_DIR = '/.ethlete/design/';
const DESIGN_MODULE = /\.(?:[cm]?[jt]s)$/u;

/** True for a JS or TS module in a design folder: the modules the fence judges and Studio reloads by frame. */
export const isDesignModule = (file: string) => file.includes(DESIGN_DIR) && DESIGN_MODULE.test(file);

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

const importRefusalOf = (specifier: string, file: string) => {
  if (
    ALLOWED_PACKAGES.has(specifier) ||
    specifier === ALLOWED_PACKAGE_PREFIX ||
    specifier.startsWith(`${ALLOWED_PACKAGE_PREFIX}/`)
  ) {
    return null;
  }

  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/[?#]/.test(specifier)) {
    const product = productFolderOf(file);

    if (product && posix.resolve(posix.dirname(file), specifier).startsWith(product)) {
      return null;
    }
  }

  const allowed = [...ALLOWED_PACKAGES, ALLOWED_PACKAGE_PREFIX, `${ALLOWED_PACKAGE_PREFIX}/*`].join(', ');

  return `Import "${specifier}" ist nicht erlaubt (erlaubt: ${allowed} und Dateien im Produktordner).`;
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

/** Returns a German refusal message for design code that imports or touches something outside the Canvas fence, otherwise null. */
export function designSourceRefusalOf(code: string, file: string): string | null {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const checker = checkerOf(source);
  let refusal: string | null = null;

  const refuse = (node: ts.Node, text: string) => {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

    refusal = `Studio lehnt diesen Design-Code ab (Zeile ${line}): ${text}`;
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

  const isRefusedProperty = (property: string, receiver: ts.Node | undefined) =>
    BANNED_PROPERTIES.has(property) ||
    (receiver !== undefined &&
      ((WINDOW_PROPERTIES.has(property) && isWindowLike(receiver)) ||
        (BANNED_GLOBALS.has(property) && isEventView(receiver))));

  const visit = (node: ts.Node) => {
    if (refusal) {
      return;
    }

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

    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      const specifier = (node.moduleSpecifier as ts.StringLiteral).text;
      const text = importRefusalOf(specifier, file);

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

    const property = propertyNameOf(node);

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

  return refusal;
}

/** Vite plugin that replaces a design source with a throwing module when it breaks the fence; it runs before the Angular plugin, so it judges the source Vite loaded. */
export function designSourceFence(): Plugin {
  return {
    name: 'studio-design-source-fence',
    enforce: 'pre',
    transform: {
      order: 'pre',
      handler(code, id) {
        const path = id.split('?')[0] ?? id;

        if (!isDesignModule(path)) {
          return undefined;
        }

        const message = designSourceRefusalOf(code, path);

        return message ? { code: `throw new Error(${JSON.stringify(message)});\n`, map: null } : undefined;
      },
    },
  };
}
