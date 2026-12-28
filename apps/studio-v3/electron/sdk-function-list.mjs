import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { isAllowedPackage } from '../design-source-fence.mts';

const LIBS = fileURLToPath(new URL('../../../libs/', import.meta.url));
const CORE_PREFIX = 'core/';
const PACKAGES = [
  { from: '@ethlete/components', root: 'components', prefix: '' },
  { from: '@ethlete/core', root: 'core', prefix: CORE_PREFIX },
];
const INTERNAL_FOLDER = /\/internals\//u;
const ANGULAR_PRIVATE = 'ɵ';
/** What Angular runs only while a class is created. */
const CREATION_CALLS = new Set([
  'inject',
  'effect',
  'afterNextRender',
  'afterRenderEffect',
  'assertInInjectionContext',
  'takeUntilDestroyed',
  'toObservable',
]);

const flat = (text) => text.replace(/\s+/gu, ' ').trim();

const withoutPaths = (text) => flat(text).replace(/import\("[^"]*"\)\./gu, '');

const libOf = (root) => join(LIBS, root, 'src/lib');

const originOf = (checker, symbol) =>
  symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;

const textOfNode = (node) =>
  flat(node.getText().replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gmu, '')).replace(/^\| /u, '');

const textOfType = (checker, type) =>
  withoutPaths(checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation));

const plainDocOf = (parts) =>
  flat(ts.displayPartsToString(parts).replace(/\{@link\s+([^\s}|]+)[^}]*\}/gu, '`$1`')) || undefined;

const docOf = (checker, symbol) => plainDocOf(symbol.getDocumentationComment(checker));

const tagsOf = (checker, symbol, name) => symbol.getJsDocTags(checker).filter((tag) => tag.name === name);

const isHidden = (checker, symbol) =>
  ['internal', 'deprecated'].some((name) => tagsOf(checker, symbol, name).length > 0);

/** The import path that gives `file`, or `null` for a type of the language or the browser. */
const packageOf = (file) => {
  if (file.startsWith(LIBS)) return `@ethlete/${relative(LIBS, file).split('/')[0]}`;
  const [, name, entry] = /\/node_modules\/((?:@[^/]+\/)?[^/]+)\/(?:types\/([^./]+)\.d\.ts$)?/u.exec(file) ?? [];
  if (!name || name === 'typescript') return null;

  return !entry || entry.startsWith('_') || name.endsWith(`/${entry}`) ? name : `${name}/${entry.replaceAll('-', '/')}`;
};

const callOf = (node) => (node && ts.isCallExpression(node) ? node : null);

const firstSentenceOf = (text) => text?.match(/^.*?(?<!\be\.g|\bi\.e)\.(?=\s|$)/u)?.[0] ?? text;

/** The function a declaration holds as written, `null` for one another call made. */
const functionOf = (declaration) => {
  if (ts.isFunctionDeclaration(declaration)) return declaration;
  let value = declaration.initializer;
  while (value && (ts.isParenthesizedExpression(value) || ts.isAsExpression(value))) value = value.expression;

  return value && (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) ? value : null;
};

/** The call that made the provider pair of which `declaration` is the inject half. */
const pairCallOf = (checker, declaration) => {
  const half = callOf(declaration.initializer);
  if (half?.expression.getText() !== 'toInjectFn') return null;

  return callOf(originOf(checker, checker.getSymbolAtLocation(half.arguments[0]))?.valueDeclaration?.initializer);
};

const isProvider = (checker, type, depth = 0) =>
  (type.isUnion() ? type.types : [type]).some(
    (member) =>
      [member.aliasSymbol?.name, member.symbol?.name].includes('EnvironmentProviders') ||
      Boolean(member.getProperty?.('provide')) ||
      (depth < 2 &&
        checker.isArrayLikeType(member) &&
        checker.getTypeArguments(member).some((item) => isProvider(checker, item, depth + 1))),
  );

/** The named types written in `nodes`, each once. */
const namedTypesIn = (checker, nodes) => {
  const found = new Set();
  const visit = (node) => {
    if (ts.isTypeReferenceNode(node)) {
      const symbol = originOf(checker, checker.getSymbolAtLocation(node.typeName));
      if (symbol) found.add(symbol);
    }
    ts.forEachChild(node, visit);
  };
  nodes.filter(Boolean).forEach(visit);

  return [...found];
};

const symbolOfType = (type) => type.aliasSymbol ?? type.symbol;

/** The named types a value of an inferred `type` leads to. */
const namedTypesOf = (checker, type, depth = 0) =>
  (type.isUnion() ? type.types : [type]).flatMap((member) => {
    const own = [type.aliasSymbol, symbolOfType(member)].filter(Boolean);
    const inner = [
      ...(member.aliasTypeArguments ?? []),
      ...(member.objectFlags & ts.ObjectFlags.Reference ? checker.getTypeArguments(member) : []),
      ...member.getCallSignatures().map((signature) => signature.getReturnType()),
    ];

    return [...own, ...(depth < 2 ? inner.flatMap((one) => namedTypesOf(checker, one, depth + 1)) : [])];
  });

const fileOf = (symbol) => symbol.declarations?.[0]?.getSourceFile().fileName ?? '';

const isSdkType = (symbol) =>
  fileOf(symbol).startsWith(LIBS) &&
  symbol.declarations.some((one) => ts.isTypeAliasDeclaration(one) || ts.isInterfaceDeclaration(one));

const isForeign = (symbol) => {
  const from = packageOf(fileOf(symbol));

  return from !== null && !isAllowedPackage(from);
};

/** Whether a value of the type `symbol` cannot be made without a package the source fence refuses: itself, or a field it requires. */
const needsForeign = (checker, symbol, seen = new Set()) => {
  if (isForeign(symbol)) return true;
  if (seen.has(symbol) || !isSdkType(symbol)) return false;
  seen.add(symbol);
  const type = checker.getDeclaredTypeOfSymbol(symbol);
  if (type.isUnion() || type.getCallSignatures().length) return false;
  const generics = symbol.declarations.flatMap((one) => one.typeParameters ?? []).map((one) => one.constraint);
  const required = checker
    .getPropertiesOfType(type)
    .filter((one) => !(one.flags & ts.SymbolFlags.Optional))
    .map((one) => one.valueDeclaration)
    .filter((one) => one && ts.isPropertySignature(one))
    .map((one) => one.type);

  return namedTypesIn(checker, [...generics, ...required]).some((one) => needsForeign(checker, one, seen));
};

/** Whether calling `callable` itself, not a function it returns, needs a class that is being created. */
const needsCreationOf = (checker) => {
  const known = new Map();
  const needs = (declaration) => {
    if (known.has(declaration)) return known.get(declaration);
    known.set(declaration, false);
    if (pairCallOf(checker, declaration)) return known.set(declaration, true).get(declaration);
    const body = (declaration.symbol?.declarations ?? [declaration]).map((one) => functionOf(one)?.body).find(Boolean);
    let found = false;
    const visit = (node) => {
      if (found || ts.isFunctionLike(node)) return;
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const target = originOf(checker, checker.getSymbolAtLocation(node.expression));
        const file = target ? fileOf(target) : '';
        const callee = target?.valueDeclaration;
        found = file.startsWith(LIBS)
          ? Boolean(callee) && (ts.isVariableDeclaration(callee) || ts.isFunctionDeclaration(callee)) && needs(callee)
          : CREATION_CALLS.has(node.expression.text) && !/\binjector\b/u.test(node.getText());
      }
      if (!found) ts.forEachChild(node, visit);
    };
    if (body) visit(body);
    known.set(declaration, found);

    return found;
  };

  return needs;
};

/** The functions that only fill a provider pair: the arguments of the call that made it. */
const pairArgumentsOf = (program, checker) => {
  const found = new Set();
  for (const file of program.getSourceFiles()) {
    if (!file.fileName.startsWith(LIBS)) continue;
    for (const statement of file.statements.filter(ts.isVariableStatement)) {
      for (const { initializer } of statement.declarationList.declarations) {
        const call = callOf(initializer);
        if (!call || !/^define\w*(?:Provider|Labels)$/u.test(call.expression.getText())) continue;
        for (const argument of call.arguments.filter(ts.isIdentifier))
          found.add(originOf(checker, checker.getSymbolAtLocation(argument)));
      }
    }
  }

  return found;
};

const needsForeignCall = (checker, { declaration: { typeParameters = [], parameters } }) => {
  const needed = parameters.filter((one) => !one.questionToken && !one.initializer).map((one) => one.type);

  return namedTypesIn(checker, [...typeParameters.map((one) => one.constraint), ...needed]).some((one) =>
    needsForeign(checker, one),
  );
};

/**
 * Why a page or component cannot call the exported function `symbol`, `null` when it can: `hidden` (deprecated or
 * internal), `provider` (it belongs into `providers`, which Studio writes), `setting` (it reads or fills what only a
 * provider sets), `package` (what it takes needs a package the source fence refuses).
 */
const reasonAgainst = ({ checker, symbol, declaration, signatures, pairArguments }) => {
  const file = declaration.getSourceFile().fileName;
  if (isHidden(checker, symbol) || symbol.name.startsWith(ANGULAR_PRIVATE) || INTERNAL_FOLDER.test(file))
    return 'hidden';
  const returned = signatures[0].getReturnType();
  if (isProvider(checker, returned)) return 'provider';
  const pair = pairCallOf(checker, declaration);
  if ((pair && pair.expression.getText() !== 'defineRootProvider') || pairArguments.has(symbol)) return 'setting';

  return signatures.every((one) => needsForeignCall(checker, one)) ? 'package' : null;
};

const parameterNameOf = (parameter, index) =>
  ts.isIdentifier(parameter.name) ? parameter.name.text : index ? `options${index + 1}` : 'options';

const parameterDefaultsOf = (parameter) => {
  if (!ts.isObjectBindingPattern(parameter.name)) return {};

  return Object.fromEntries(
    parameter.name.elements.flatMap((one) =>
      one.initializer ? [[(one.propertyName ?? one.name).getText(), textOfNode(one.initializer)]] : [],
    ),
  );
};

/** One way to call a function: its text, its parameters and the types it names. */
const callEntryOf = (checker, name, signature, docs) => {
  const written = signature.declaration;
  const parameters = written.parameters.map((parameter, index) => {
    const own = parameterNameOf(parameter, index);

    return {
      name: own,
      rest: Boolean(parameter.dotDotDotToken),
      optional: Boolean(parameter.questionToken || parameter.initializer),
      type: parameter.type ? textOfNode(parameter.type) : textOfType(checker, checker.getTypeAtLocation(parameter)),
      ...(parameter.initializer ? { default: textOfNode(parameter.initializer) } : {}),
      fieldDefaults: parameterDefaultsOf(parameter),
      doc: docs.get(own) || undefined,
    };
  });
  const generics = written.typeParameters?.length ? `<${written.typeParameters.map(textOfNode).join(', ')}>` : '';
  const takes = parameters.map((one) => `${one.rest ? '...' : ''}${one.name}${one.optional ? '?' : ''}: ${one.type}`);
  const isAsWritten = written.type && !checker.getTypeAtLocation(written.type).isTypeParameter();
  const returned = isAsWritten ? textOfNode(written.type) : textOfType(checker, signature.getReturnType());
  const returns = isAsWritten
    ? namedTypesIn(checker, [written.type])
    : namedTypesOf(checker, signature.getReturnType());
  const constraints = (written.typeParameters ?? []).map((one) => one.constraint);

  return {
    text: `${name}${generics}(${takes.join(', ')}): ${returned}`,
    parameters,
    types: [...namedTypesIn(checker, [...constraints, ...written.parameters.map((one) => one.type)]), ...returns],
    returns,
  };
};

const functionEntryOf = (checker, { symbol, declaration, signatures }) => {
  const docs = new Map(
    tagsOf(checker, symbol, 'param').map((tag) => {
      const [, name = '', text = ''] = /^(\S+)\s*(?:-\s*)?([\s\S]*)$/u.exec(plainDocOf(tag.text) ?? '') ?? [];

      return [name, text];
    }),
  );
  const calls = (pairCallOf(checker, declaration) ? signatures.slice(0, 1) : signatures)
    .filter((one) => !needsForeignCall(checker, one))
    .map((one) => callEntryOf(checker, symbol.name, one, docs));

  return {
    calls,
    doc: docOf(checker, symbol),
    returnDoc: plainDocOf(tagsOf(checker, symbol, 'returns')[0]?.text),
    types: calls.flatMap((one) => one.types),
    returns: calls.flatMap((one) => one.returns),
  };
};

const literalsOf = (type) => {
  const members = type.isUnion() ? type.types : [type];

  return members.every((one) => one.isStringLiteral() || one.isNumberLiteral())
    ? members.map((one) => String(one.value))
    : [];
};

const fieldOf = (checker, property) => {
  const declaration = property.valueDeclaration ?? property.declarations?.[0];
  const type = checker.getTypeOfSymbol(property);
  const node = declaration && ts.isPropertySignature(declaration) ? declaration.type : undefined;
  const values = literalsOf(checker.getNonNullableType(type)).toSorted();
  const fallback = tagsOf(checker, property, 'default')[0] ?? tagsOf(checker, property, 'defaultValue')[0];

  return {
    name: property.name,
    optional: Boolean(property.flags & ts.SymbolFlags.Optional),
    type: node ? textOfNode(node) : textOfType(checker, type),
    ...(values.length ? { values } : {}),
    ...(fallback ? { default: flat(ts.displayPartsToString(fallback.text)).replaceAll('`', '') } : {}),
    doc: firstSentenceOf(docOf(checker, property)),
    types: node ? namedTypesIn(checker, [node]) : namedTypesOf(checker, type),
  };
};

/** The SDK object types `declaration` adds its own fields to. */
const basesOf = (checker, declaration) => {
  const nodes = ts.isInterfaceDeclaration(declaration)
    ? (declaration.heritageClauses ?? []).flatMap(({ types }) => types.map((one) => one.expression))
    : ts.isIntersectionTypeNode(declaration.type)
      ? declaration.type.types.filter(ts.isTypeReferenceNode).map((one) => one.typeName)
      : [];

  return nodes
    .map((one) => originOf(checker, checker.getSymbolAtLocation(one)))
    .filter((one) => one && isSdkType(one) && !isForeign(one));
};

const typeEntryOf = (checker, symbol) => {
  const declaration = symbol.declarations.find(
    (one) => ts.isTypeAliasDeclaration(one) || ts.isInterfaceDeclaration(one),
  );
  const type = checker.getDeclaredTypeOfSymbol(symbol);
  const doc = firstSentenceOf(docOf(checker, symbol));
  const values = literalsOf(type).toSorted();
  if (values.length) return { doc, values, types: [] };
  const isObject = !type.isUnion() && !type.getCallSignatures().length && !(type.flags & ts.TypeFlags.Conditional);
  const bases = isObject ? basesOf(checker, declaration) : [];
  const inherited = new Set(
    bases.flatMap((one) => checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(one)).map(({ name }) => name)),
  );
  const properties = isObject
    ? checker
        .getPropertiesOfType(type)
        .filter((one) => fileOf(one).startsWith(LIBS) && !isHidden(checker, one) && !one.name.startsWith('__'))
        .filter((one) => !inherited.has(one.name))
    : [];
  if (properties.length || bases.length) {
    const fields = properties.map((one) => fieldOf(checker, one));

    return {
      doc,
      fields,
      bases: bases.map(({ name }) => name),
      types: [...bases, ...fields.flatMap(({ types }) => types)],
    };
  }
  const written = ts.isTypeAliasDeclaration(declaration) ? declaration.type : null;

  return {
    doc,
    text: written ? textOfNode(written) : 'object',
    types: written ? namedTypesIn(checker, [written]) : [],
  };
};

/** Every exported function of `@ethlete/components` and `@ethlete/core`, each with the `reason` a page or component cannot call it, `null` when it can. */
export const sdkFunctionsIn = ({ program, checker }) => {
  const pairArguments = pairArgumentsOf(program, checker);

  return PACKAGES.flatMap(({ from, root, prefix }) => {
    const entry = program.getSourceFile(join(LIBS, root, 'src/index.ts'));
    const exported = checker.getExportsOfModule(checker.getSymbolAtLocation(entry));

    return exported.flatMap((one) => {
      const symbol = originOf(checker, one);
      const declaration = symbol.valueDeclaration;
      if (!declaration || !(ts.isVariableDeclaration(declaration) || ts.isFunctionDeclaration(declaration))) return [];
      const file = declaration.getSourceFile().fileName;
      const signatures = checker.getTypeOfSymbol(symbol).getCallSignatures();
      if (!signatures.length || !file.startsWith(`${libOf(root)}/`)) return [];
      const group = `${prefix}${relative(libOf(root), dirname(file)).replace(/(?:^|\/)headless(?=\/|$)/u, '')}`;
      const reason = reasonAgainst({ checker, symbol, declaration, signatures, pairArguments });

      return [{ name: one.name, from, group, reason, symbol, declaration, signatures }];
    });
  });
};

/** The page of a function of the folder `group`: the nearest folder upwards that is a part, else one for its top folder. */
const pageOf = (parts, group) => {
  for (let at = group; at && at !== '.'; at = dirname(at)) if (parts.has(at)) return at;

  return group.split('/', group.startsWith(CORE_PREFIX) ? 2 : 1).join('/');
};

/**
 * `{ <page>: { from, functions, types } }`: the functions of the SDK a page or component can call and every SDK type
 * their signatures lead to, by the part in `list` (see `sdkInputListOf`) an agent finds them at.
 */
export const sdkFunctionPagesOf = (sdk, list) => {
  const { checker } = sdk;
  const needsCreation = needsCreationOf(checker);
  const parts = new Set(
    Object.entries(list.parts).flatMap(([part, { classes }]) =>
      Object.values(classes).some(({ selector }) => selector) ? [part] : [],
    ),
  );
  const callable = sdkFunctionsIn(sdk)
    .filter(({ reason }) => !reason)
    .map((one) => ({
      ...functionEntryOf(checker, one),
      name: one.name,
      from: one.from,
      page: pageOf(parts, one.group),
      atCreation: needsCreation(one.declaration),
    }))
    .toSorted((a, b) => a.name.localeCompare(b.name, 'en'));
  const makers = new Map();
  for (const { name, page, returns } of callable)
    for (const symbol of new Set(returns)) makers.set(symbol, [...(makers.get(symbol) ?? []), { name, page }]);

  const pages = {};
  for (const one of callable) (pages[one.page] ??= { from: one.from, functions: [], types: [] }).functions.push(one);
  for (const page of Object.values(pages)) {
    const types = new Map();
    const open = page.functions.flatMap((one) => one.types);
    while (open.length) {
      const symbol = open.pop();
      if (types.has(symbol) || !isSdkType(symbol) || isForeign(symbol)) continue;
      const entry = typeEntryOf(checker, symbol);
      types.set(symbol, { name: symbol.name, madeBy: makers.get(symbol) ?? [], ...entry });
      open.push(...entry.types);
    }
    page.types = [...types.values()].toSorted((a, b) => a.name.localeCompare(b.name, 'en'));
  }

  return pages;
};
