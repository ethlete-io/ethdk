import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { onceByContent } from './by-content.mjs';
import { classOf } from './split-class.mjs';

const pathOf = (name) => fileURLToPath(new URL(name, import.meta.url));
const PAGE = pathOf('./page.component.ts');
const STUDIO = pathOf('./studio-design.d.ts');
const GLOBALS = pathOf('./page-globals.d.ts');
const STUDIO_TEXT = `import { Signal } from '@angular/core';
export interface StudioRow<Id extends string> { readonly [field: string]: string; readonly __set?: Id }
export declare const injectStudioRows: <Id extends string>(id: Id) => Signal<readonly StudioRow<Id>[]>;
export declare const injectStudioFrame: () => { readonly device: Signal<'desktop' | 'tablet' | 'phone'>; readonly width: Signal<number> };
`;
const CORE = ['signal', 'computed', 'linkedSignal', 'inject', 'input', 'model', 'viewChild', 'viewChildren'];
// A page class may leave its imports to Studio, which writes them with the file.
const GLOBALS_TEXT = `import * as core from '@angular/core';
import * as studio from 'studio:design';
declare global {
${CORE.map((name) => `  const ${name}: typeof core.${name};`).join('\n')}
  const injectStudioRows: typeof studio.injectStudioRows;
  const injectStudioFrame: typeof studio.injectStudioFrame;
}
`;
const OPTIONS = {
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ES2022,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  types: [],
  lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
};
const NAMED = new Set(['Signal', 'WritableSignal', 'ElementRef', 'StudioRow']);
const MAX_DEPTH = 6;
const MAX_LENGTH = 600;

const libraryFiles = new Map();

const programOf = (source, studioText = STUDIO_TEXT) => {
  const texts = new Map([
    [PAGE, source],
    [STUDIO, studioText],
    [GLOBALS, GLOBALS_TEXT],
  ]);
  const host = ts.createCompilerHost(OPTIONS, true);
  const { getSourceFile, fileExists, readFile } = host;
  host.fileExists = (path) => texts.has(path) || fileExists(path);
  host.readFile = (path) => texts.get(path) ?? readFile(path);
  host.getSourceFile = (path, ...rest) => {
    if (texts.has(path)) return ts.createSourceFile(path, texts.get(path), OPTIONS.target, true);
    if (!libraryFiles.has(path)) libraryFiles.set(path, getSourceFile(path, ...rest));

    return libraryFiles.get(path);
  };
  host.resolveModuleNameLiterals = (literals, from) =>
    literals.map(({ text }) => {
      if (text === 'studio:design')
        return { resolvedModule: { resolvedFileName: STUDIO, extension: '.d.ts', isExternalLibraryImport: false } };
      // The sources of the SDK would cost seconds: what comes from there has no type here.
      const isRead = text === '@angular/core' || from.includes('/node_modules/');

      return isRead ? ts.resolveModuleName(text, from, OPTIONS, host) : { resolvedModule: undefined };
    });

  return ts.createProgram([PAGE, GLOBALS], OPTIONS, host);
};

const keyOf = (name) => (/^[A-Za-z_$][\w$]*$/u.test(name) ? name : JSON.stringify(name));

/** Writes a type so that it can stand in another file: a type of the page's own file is written out. Throws where that is not possible. */
const writerOf = (checker, page) => {
  const inScope = new Set();
  const textOf = (type, depth = 0) => {
    const next = (one) => textOf(one, depth + 1);
    if (inScope.has(type)) return type.symbol.name;
    if (type.flags & ts.TypeFlags.Any && type.intrinsicName === 'any') return 'any';
    if (depth > MAX_DEPTH || type.flags & ts.TypeFlags.Any || type.isTypeParameter()) throw new Error('no type');
    if (type.aliasSymbol && NAMED.has(type.aliasSymbol.name) && type.aliasTypeArguments)
      return `${type.aliasSymbol.name}<${type.aliasTypeArguments.map(next).join(', ')}>`;
    if (type.flags & ts.TypeFlags.Boolean) return 'boolean';
    if (type.isUnion()) {
      const parts = [...new Set(type.types.map(next))];
      const isBoolean = parts.includes('true') && parts.includes('false');
      const kept = isBoolean ? [...parts.filter((part) => part !== 'true' && part !== 'false'), 'boolean'] : parts;
      const isEmpty = (part) => part === 'null' || part === 'undefined';

      return [...kept.filter((part) => !isEmpty(part)), ...kept.filter(isEmpty)]
        .map((part) => (part.includes('=>') && !part.startsWith('{') ? `(${part})` : part))
        .join(' | ');
    }
    if (type.isStringLiteral())
      return `'${JSON.stringify(type.value).slice(1, -1).replaceAll('\\"', '"').replaceAll("'", "\\'")}'`;
    if (!(type.flags & ts.TypeFlags.Object)) {
      if (type.isIntersection() || type.flags & ts.TypeFlags.Instantiable) throw new Error('no type');

      return checker.typeToString(type);
    }
    const declarations = type.symbol?.declarations ?? [];
    const isOwn = declarations.some((node) => node.getSourceFile() === page);
    const args = checker.getTypeArguments(type).filter((one) => !one.isTypeParameter?.() || !one.isThisType);
    if (checker.isArrayType(type)) {
      const row = next(args[0]);
      const isReadonly = type.symbol.name === 'ReadonlyArray';

      return `${isReadonly ? 'readonly ' : ''}${/ \| |=>/u.test(row) && !row.startsWith('{') ? `(${row})` : row}[]`;
    }
    if (checker.isTupleType(type)) return `[${args.map(next).join(', ')}]`;
    const isWrittenOut = isOwn || type.symbol?.name === '__type' || type.symbol?.name === '__object';
    if (!isWrittenOut) {
      const from = declarations[0]?.getSourceFile().fileName ?? '';
      if (!NAMED.has(type.symbol.name) && !/\/typescript\/lib\/lib\./u.test(from)) throw new Error('no type');

      return `${type.symbol.name}${args.length ? `<${args.map(next).join(', ')}>` : ''}`;
    }
    if (type.isClass()) throw new Error('no type');
    const [call, ...more] = type.getCallSignatures();
    const properties = type.getProperties();
    if (call) {
      if (more.length || properties.length) throw new Error('no type');
      const own = call.typeParameters ?? [];
      for (const one of own) inScope.add(one);
      const generics = own.map((one) => {
        const limit = one.getConstraint();

        return `${one.symbol.name}${limit ? ` extends ${next(limit)}` : ''}`;
      });
      const parameters = call.parameters.map((parameter) => {
        const node = parameter.valueDeclaration;
        const isOptional = checker.isOptionalParameter(node);
        const own = checker.getTypeOfSymbolAtLocation(parameter, page);

        return `${parameter.name}${isOptional ? '?' : ''}: ${next(isOptional ? checker.getNonNullableType(own) : own)}`;
      });

      return `${generics.length ? `<${generics.join(', ')}>` : ''}(${parameters.join(', ')}) => ${next(call.getReturnType())}`;
    }
    const indexed = checker.getIndexInfosOfType(type).map((info) => `[key: ${next(info.keyType)}]: ${next(info.type)}`);
    const members = properties.map((property) => {
      const isOptional = Boolean(property.flags & ts.SymbolFlags.Optional);
      const own = checker.getTypeOfSymbolAtLocation(property, page);

      return `${keyOf(property.name)}${isOptional ? '?' : ''}: ${next(own)}`;
    });

    return members.length || indexed.length ? `{ ${[...indexed, ...members].join('; ')} }` : '{}';
  };

  return textOf;
};

/** The TypeScript type of each member of the page's class by its name, written so that another file can hold it; a member whose type rests on what is not known here (a class of the SDK, `any`) is missing. */
export function memberTypesOf(source) {
  const types = new Map();
  if (!source) return types;
  const program = programOf(source);
  const checker = program.getTypeChecker();
  const page = program.getSourceFile(PAGE);
  const textOf = writerOf(checker, page);
  for (const { name } of classOf(page)?.members ?? []) {
    if (!name) continue;
    try {
      const text = textOf(checker.getTypeAtLocation(name));
      if (text.length <= MAX_LENGTH) types.set(name.text, text);
    } catch (error) {
      if (error.message !== 'no type') throw error;
    }
  }

  return types;
}

const rowTextOf = ({ id, fields, rows = [] }) =>
  `${JSON.stringify(id)}: { ${[...new Set([fields, ...rows].flatMap(Object.keys))]
    .map((field) => `readonly ${field}: string;`)
    .join(' ')} readonly __set?: ${JSON.stringify(id)} };`;

const studioTextOf = (sets) =>
  STUDIO_TEXT.replace(
    /^export interface StudioRow<.*$/mu,
    () => `interface StudioSets { ${sets.map(rowTextOf).join(' ')} }
export type StudioRow<Id extends string> = Id extends keyof StudioSets
  ? StudioSets[Id]
  : { readonly [field: string]: string };`,
  );

/**
 * What the class in `source` does with the rows of the data sets `sets`: `lacking`, each field `{ set, field }` it reads that a row
 * does not have, and `members`, by name each member whose call gives such rows, as `{ set, fields }` with the fields a row has there.
 */
export const rowReadsOf = onceByContent((source, sets) => {
  const program = programOf(source, studioTextOf(sets));
  const checker = program.getTypeChecker();
  const page = program.getSourceFile(PAGE);
  const lacking = new Map();
  const members = {};
  const setOf = (type) => {
    const brand = checker.getPropertyOfType(type, '__set');
    const id = brand && checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(brand, page));

    return id?.isStringLiteral() ? id.value : null;
  };
  const noteRead = (at, field) => {
    const type = checker.getNonNullableType(checker.getTypeAtLocation(at));
    const set = setOf(type);
    if (!set || field in Object.prototype || checker.getPropertyOfType(type, field)) return;
    lacking.set(`${set}.${field}`, { set, field });
  };
  const visit = (node) => {
    if (ts.isPropertyAccessExpression(node)) noteRead(node.expression, node.name.text);
    else if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
      noteRead(node.expression, node.argumentExpression.text);
    } else if (ts.isObjectBindingPattern(node)) {
      for (const { propertyName, name, dotDotDotToken } of node.elements) {
        const field = propertyName ?? name;
        if (!dotDotDotToken && ts.isIdentifier(field)) noteRead(node, field.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(page);
  for (const { name } of classOf(page)?.members ?? []) {
    if (!name || !ts.isIdentifier(name)) continue;
    const [call] = checker.getTypeAtLocation(name).getCallSignatures();
    const rows = call && checker.getNonNullableType(call.getReturnType());
    const row = rows && checker.getIndexTypeOfType(rows, ts.IndexKind.Number);
    const set = row && setOf(row);
    if (set) members[name.text] = { set, fields: checker.getPropertiesOfType(row).map((field) => field.name) };
  }

  return { lacking: [...lacking.values()], members };
});
