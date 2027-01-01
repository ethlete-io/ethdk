import { readFileSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import ts from 'typescript';
import {
  classOfIdentifier,
  compilerOptionsOf,
  decoratorArgOf,
  propertyOf,
  stringLiteralsOf,
} from './sdk-part-inputs.mjs';

export const SDK_INPUT_LIST_FILE = fileURLToPath(new URL('./sdk-input-list.json', import.meta.url));

const SOURCE = fileURLToPath(new URL('../../../libs/components/src', import.meta.url));
const LIB = join(SOURCE, 'lib');
const CORE_SOURCE = fileURLToPath(new URL('../../../libs/core/src', import.meta.url));
const CORE_LIB = join(CORE_SOURCE, 'lib');
const ENTRY_FILE = join(SOURCE, 'index.ts');
const CORE_ENTRY_FILE = join(CORE_SOURCE, 'index.ts');
/** A variable named by more folders than this is a shared token, listed once. */
const SHARED_FROM = 3;

const groupOf = (file) => relative(LIB, dirname(file)).replace(/\/headless(?=\/|$)/u, '');

const firstSentenceOf = (text) => {
  const flat = text.replace(/\s+/gu, ' ').trim();

  return flat.match(/^.*?(?<!\be\.g|\bi\.e)\.(?=\s|$)/u)?.[0] ?? flat;
};

const docOf = (checker, symbol) =>
  firstSentenceOf(ts.displayPartsToString(symbol.getDocumentationComment(checker))) || undefined;

const isInternal = (checker, symbol) => symbol.getJsDocTags(checker).some((tag) => tag.name === 'internal');

/** `{ default }` for a literal default; a computed one (an injected config, `new Date()`) is left out. */
const defaultOf = (checker, expression) => {
  if (expression.kind === ts.SyntaxKind.NullKeyword) return { default: null };
  const type = checker.getTypeAtLocation(expression);
  if (type.isStringLiteral() || type.isNumberLiteral()) return { default: type.value };
  if (type.flags & ts.TypeFlags.BooleanLiteral) return { default: type.intrinsicName === 'true' };
  const text = expression.getText();

  return text === '[]' || text === '{}' ? { default: text } : {};
};

const INPUT_CALL = /^(?:input|model)\b/u;

const valuesOf = (type) => stringLiteralsOf(type).filter(Boolean);

/** Whether `type` takes a plain value beside its listed `values`: free text, a number, true or false. */
const isOpen = (type) =>
  (type.isUnion() ? type.types : [type]).some(
    (member) =>
      !member.isStringLiteral() && !(member.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Object)),
  );

const typeTextOf = (checker, type) => checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation);

/** `{ fields }` of an SDK `…Config` object an input takes, such as the buttons of `etScrollableButtons`. */
const configFieldsOf = (checker, type) => {
  const config = (type.isUnion() ? type.types : [type]).find(
    (member) =>
      /Config$/u.test((member.aliasSymbol ?? member.symbol)?.name ?? '') &&
      (member.aliasSymbol ?? member.symbol).declarations?.[0].getSourceFile().fileName.startsWith(`${LIB}/`),
  );
  if (!config) return {};
  const fields = Object.fromEntries(
    config.getProperties().map((symbol) => {
      const declaration = symbol.valueDeclaration ?? symbol.declarations[0];
      const field = checker.getTypeOfSymbolAtLocation(symbol, declaration);
      const values = valuesOf(field);
      const fallback = symbol.getJsDocTags(checker).find((tag) => tag.name === 'default');

      return [
        symbol.name,
        {
          type: typeTextOf(checker, field),
          ...(values.length ? { values } : {}),
          ...(fallback ? { default: ts.displayPartsToString(fallback.text).replace(/^'(.*)'$/u, '$1') } : {}),
          ...(/Responsive|BreakpointInput|BreakpointMap/u.test(declaration.getText()) ? { perScreenSize: true } : {}),
          doc: docOf(checker, symbol),
        },
      ];
    }),
  );

  return Object.keys(fields).length ? { fields } : {};
};

/** Whether an SDK colour theme fits an input of `type`, so the name of a registered one does too. */
const takesColorTheme = (type) =>
  (type.isUnion() ? type.types : [type]).some((member) => (member.aliasSymbol ?? member.symbol)?.name === 'ColorTheme');

const CREATION_HOOKS = new Set(['ngOnInit', 'ngAfterContentInit', 'ngAfterViewInit']);

const runsAtCreation = (read) => {
  for (let node = read.parent; node; node = node.parent) {
    if (ts.isConstructorDeclaration(node)) return true;
    if (ts.isMethodDeclaration(node)) return CREATION_HOOKS.has(node.name.getText());
    if (ts.isPropertyDeclaration(node)) return true;
    if (!ts.isArrowFunction(node) && !ts.isFunctionExpression(node)) {
      if (ts.isFunctionLike(node)) return false;
      continue;
    }
    const call = node.parent;
    const callee = ts.isCallExpression(call) ? call.expression.getText() : '';
    if (callee === 'untracked') continue;
    const name = callee === 'effect' && ts.isVariableDeclaration(call.parent) ? call.parent.name.getText() : null;
    if (!name || !new RegExp(`\\b${name}\\.destroy\\(\\)`, 'u').test(node.body.getText())) return false;
  }

  return false;
};

/** Whether `read` runs only while its class is created: straight in the constructor, a field or an init hook, or in an effect that destroys itself. */
const isCreationRead = (read) =>
  ts.isCallExpression(read.parent) && read.parent.expression === read && runsAtCreation(read);

/** The declarations of the inputs that are read somewhere, but never after their class was created. */
const creationInputsOf = (program, checker) => {
  const reads = new Map();
  const templates = [];
  for (const file of program.getSourceFiles()) {
    if (![LIB, CORE_LIB].some((lib) => file.fileName.startsWith(`${lib}/`))) continue;
    const visit = (node) => {
      if (ts.isDecorator(node)) templates.push(node.getText());
      if (ts.isPropertyAccessExpression(node)) {
        const declaration = checker.getSymbolAtLocation(node.name)?.valueDeclaration;
        if (declaration && ts.isPropertyDeclaration(declaration) && INPUT_CALL.test(declaration.initializer?.getText()))
          reads.set(declaration, [...(reads.get(declaration) ?? []), node]);
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  const drawn = templates.join('\n');

  return new Set(
    [...reads].flatMap(([declaration, nodes]) =>
      nodes.every(isCreationRead) && !new RegExp(`\\b${declaration.name.getText()}\\(\\)`, 'u').test(drawn)
        ? [declaration]
        : [],
    ),
  );
};

/** The input or model a class member declares, or `null` for every other member. */
const signalOf = (checker, symbol) => {
  const member = symbol.valueDeclaration;
  if (!member || !ts.isPropertyDeclaration(member)) return null;
  if (ts.getCombinedModifierFlags(member) & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) return null;
  const type = checker.getTypeOfSymbolAtLocation(symbol, member);
  if (!type.getProperties().some((property) => property.name.includes('INPUT_SIGNAL_BRAND_WRITE_TYPE'))) return null;
  if (isInternal(checker, symbol)) return null;

  const read = type.getCallSignatures()[0].getReturnType();
  const call = member.initializer && ts.isCallExpression(member.initializer) ? member.initializer : null;
  const required = call?.expression.getText() === 'input.required' || call?.expression.getText() === 'model.required';
  const [first, second] = call?.arguments ?? [];
  const options = required ? first : second;
  const alias = options && ts.isObjectLiteralExpression(options) ? propertyOf(options, 'alias') : undefined;
  const values = valuesOf(read);

  const transforms = options && ts.isObjectLiteralExpression(options) && propertyOf(options, 'transform');
  const keepsUnset = !transforms || /\bundefined\b/u.test(call.typeArguments?.[0]?.getText() ?? '');
  const isUnset =
    /^(?:input|model)$/u.test(call?.expression.getText() ?? '') &&
    keepsUnset &&
    (!first || first.getText() === 'undefined');

  return {
    name: alias?.text ?? symbol.name,
    member,
    input: {
      type: typeTextOf(checker, read),
      ...(/^model\b/u.test(call?.expression.getText() ?? '') ? { twoWay: true } : {}),
      ...(values.length ? { values, ...(isOpen(read) ? { open: true } : {}) } : {}),
      ...(required ? { required } : isUnset ? { unset: true } : first ? defaultOf(checker, first) : {}),
      ...(takesColorTheme(read) ? { theme: 'color' } : {}),
      ...(/BreakpointTransform|BreakpointInput/u.test(member.getText()) ? { perScreenSize: true } : {}),
      doc: docOf(checker, symbol),
      ...configFieldsOf(checker, read),
    },
  };
};

const ownInputsOf = (checker, declaration) =>
  checker
    .getTypeAtLocation(declaration)
    .getProperties()
    .map((symbol) => signalOf(checker, symbol))
    .filter(Boolean);

/** A setter or field input of a directive outside the SDK, such as `RouterLink`, which has only its type and doc. */
const decoratorInputOf = (checker, declaration, name) => {
  const symbol = checker.getTypeAtLocation(declaration).getProperty(name);
  if (!symbol) return null;
  const type = checker.getTypeOfSymbolAtLocation(symbol, declaration);

  return { type: typeTextOf(checker, type), doc: docOf(checker, symbol) };
};

/** The class member of each listed input. */
const memberOf = new WeakMap();

const unwrapped = (expression) =>
  ts.isAsExpression(expression) || ts.isSatisfiesExpression(expression) || ts.isParenthesizedExpression(expression)
    ? unwrapped(expression.expression)
    : expression;

const declarationOfName = (checker, node) => {
  const symbol = checker.getSymbolAtLocation(node);
  const target = symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;

  return target?.valueDeclaration;
};

const listedStringsOf = (checker, expression) => {
  const value = unwrapped(expression);
  if (ts.isStringLiteralLike(value)) return [value.text];
  if (ts.isArrayLiteralExpression(value))
    return value.elements.flatMap((element) =>
      listedStringsOf(checker, ts.isSpreadElement(element) ? element.expression : element),
    );
  const constant = ts.isIdentifier(value) ? declarationOfName(checker, value)?.initializer : undefined;
  if (constant) return listedStringsOf(checker, constant);
  throw new Error(`${expression.getSourceFile().fileName}: cannot read the input names of ${expression.getText()}`);
};

const inputsOf = (checker, declaration) => {
  const inputs = Object.fromEntries(
    ownInputsOf(checker, declaration).map(({ name, input, member }) => {
      memberOf.set(input, member);

      return [name, input];
    }),
  );
  const hostDirectives = propertyOf(decoratorArgOf(declaration), 'hostDirectives');

  for (const entry of hostDirectives && ts.isArrayLiteralExpression(hostDirectives) ? hostDirectives.elements : []) {
    if (!ts.isObjectLiteralExpression(entry)) continue;
    const forwarded = propertyOf(entry, 'inputs');
    const directive = propertyOf(entry, 'directive');
    if (!forwarded || !directive) continue;
    const target = classOfIdentifier(checker, directive);
    if (!target) throw new Error(`${declaration.name.text}: host directive ${directive.getText()} not found`);
    const known = inputsOf(checker, target);

    for (const mapping of listedStringsOf(checker, forwarded)) {
      const [inner, outer = inner] = mapping.split(':').map((part) => part.trim());
      const input = known[inner] ?? decoratorInputOf(checker, target, inner);
      if (!input) throw new Error(`${declaration.name.text}: ${directive.getText()} has no input ${inner}`);
      inputs[outer] = input;
    }
  }

  return inputs;
};

const CONTENT_PLACE = /<ng-content\b(?:[^>"]|"[^"]*")*>/gu;

const templateOf = (declaration) => {
  const decorator = decoratorArgOf(declaration);
  const inline = decorator && propertyOf(decorator, 'template');
  const url = decorator && propertyOf(decorator, 'templateUrl');

  return (
    inline?.text ?? (url ? readFileSync(join(dirname(declaration.getSourceFile().fileName), url.text), 'utf8') : '')
  );
};

/** The places a component's own template has for content: the selector each one takes, `*` for any other content. */
const slotsOf = (declaration) => {
  const template = templateOf(declaration);

  return [
    ...new Set((template.match(CONTENT_PLACE) ?? []).map((place) => /\bselect="([^"]*)"/u.exec(place)?.[1] ?? '*')),
  ];
};

const CONTENT_QUERY = /^contentChild(?:ren)?\b/u;

/** Whether a component or directive needs the content of its host in the same template: it has a template of its own, or it or a host directive queries that content. */
const holdsContent = (checker, declaration) => {
  const decorated = (ts.getDecorators(declaration) ?? []).map(({ expression }) => expression);
  if (decorated.some((call) => ts.isCallExpression(call) && call.expression.getText() === 'Component')) return true;
  const members = checker.getTypeAtLocation(declaration).getProperties();
  if (members.some(({ valueDeclaration }) => CONTENT_QUERY.test(valueDeclaration?.initializer?.getText() ?? '')))
    return true;
  const hostDirectives = propertyOf(decoratorArgOf(declaration), 'hostDirectives');

  return (hostDirectives && ts.isArrayLiteralExpression(hostDirectives) ? [...hostDirectives.elements] : []).some(
    (entry) => {
      const directive = ts.isObjectLiteralExpression(entry) ? propertyOf(entry, 'directive') : entry;
      const target = directive && classOfIdentifier(checker, directive);

      return Boolean(target) && holdsContent(checker, target);
    },
  );
};

/** Whether the SDK's own css styles the host of a component or directive: it is a component, or it or a host directive sets a class there. A class bound in core is a theme, which sets variables only. */
const hasLook = (checker, declaration) => {
  const decorated = (ts.getDecorators(declaration) ?? []).map(({ expression }) => expression);
  if (decorated.some((call) => ts.isCallExpression(call) && call.expression.getText() === 'Component')) return true;
  const host = propertyOf(decoratorArgOf(declaration), 'host');
  const names = host && ts.isObjectLiteralExpression(host) ? host.properties.map(({ name }) => name?.text ?? '') : [];
  const isCore = declaration.getSourceFile().fileName.startsWith(`${CORE_LIB}/`);
  if (names.some((name) => name === 'class' || name.startsWith('[class.') || (name === '[class]' && !isCore)))
    return true;
  const hostDirectives = propertyOf(decoratorArgOf(declaration), 'hostDirectives');

  return (hostDirectives && ts.isArrayLiteralExpression(hostDirectives) ? [...hostDirectives.elements] : []).some(
    (entry) => {
      const directive = ts.isObjectLiteralExpression(entry) ? propertyOf(entry, 'directive') : entry;
      const target = directive && classOfIdentifier(checker, directive);

      return Boolean(target) && hasLook(checker, target);
    },
  );
};

const ATTRIBUTE_READ = /^(?:get|has)Attribute$/u;

const nameNodeOf = (node) => {
  if (ts.isNewExpression(node) && node.expression.getText() === 'HostAttributeToken') return node.arguments?.[0];
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression))
    return ATTRIBUTE_READ.test(node.expression.name.text) ? node.arguments[0] : undefined;
};

const functionOf = (checker, identifier) => {
  const symbol = checker.getSymbolAtLocation(identifier);
  const target = symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  const declaration = target?.valueDeclaration;
  const isFunction =
    declaration &&
    (ts.isFunctionDeclaration(declaration) ||
      (ts.isVariableDeclaration(declaration) && declaration.initializer && ts.isFunctionLike(declaration.initializer)));
  const file = declaration?.getSourceFile().fileName;

  return isFunction && [LIB, CORE_LIB].some((lib) => file.startsWith(`${lib}/`)) ? declaration : null;
};

const isInjectedHostRef = (checker, node) => {
  const name = ts.isPropertyAccessExpression(node) ? node.name : node;
  const initializer =
    ts.isIdentifier(name) || ts.isPrivateIdentifier(name) ? declarationOfName(checker, name)?.initializer : undefined;
  const value = initializer && unwrapped(initializer);

  return Boolean(
    value &&
    ts.isCallExpression(value) &&
    value.expression.getText() === 'inject' &&
    value.arguments[0]?.getText() === 'ElementRef',
  );
};

const isHostElement = (checker, node) => {
  const value = unwrapped(node);
  if (ts.isCallExpression(value)) return value.expression.getText() === 'injectHostElement';
  if (ts.isPropertyAccessExpression(value) && value.name.text === 'nativeElement')
    return isInjectedHostRef(checker, value.expression);
  const name = ts.isPropertyAccessExpression(value) ? value.name : value;
  if (!ts.isIdentifier(name) && !ts.isPrivateIdentifier(name)) return false;
  const initializer = declarationOfName(checker, name)?.initializer;

  return Boolean(initializer) && isHostElement(checker, initializer);
};

const isReadonlyProperty = (checker, access) =>
  Boolean(
    checker
      .getSymbolAtLocation(access.name)
      ?.declarations?.some((member) => ts.getCombinedModifierFlags(member) & ts.ModifierFlags.Readonly),
  );

const reflectedAttributeOf = (checker, node) => {
  if (!ts.isPropertyAccessExpression(node) || !isHostElement(checker, node.expression)) return undefined;
  const { parent } = node;
  const isCalled = ts.isCallExpression(parent) && parent.expression === node;
  const isWritten =
    ts.isBinaryExpression(parent) && parent.left === node && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken;
  if (isCalled || isWritten || isReadonlyProperty(checker, node) || !runsAtCreation(node)) return undefined;

  return node.name.text.replace(/^aria(?=[A-Z])/u, 'aria-').toLowerCase();
};

const staticAttributesOf = (checker, declaration) => {
  const names = new Set();
  const seen = new Set();
  const follow = (target) => {
    if (!target || seen.has(target)) return;
    seen.add(target);
    visit(target);
  };
  const visit = (node) => {
    const nameNode = nameNodeOf(node);
    if (nameNode) {
      const type = checker.getTypeAtLocation(nameNode);
      if (type.isStringLiteral()) names.add(type.value.toLowerCase());
      else if (ts.isNewExpression(node))
        throw new Error(`${node.getSourceFile().fileName}: HostAttributeToken without a literal name`);
    }
    const reflected = reflectedAttributeOf(checker, node);
    if (reflected) names.add(reflected);
    if (ts.isIdentifier(node)) follow(functionOf(checker, node));
    if (ts.isClassDeclaration(node)) {
      for (const clause of node.heritageClauses ?? [])
        if (clause.token === ts.SyntaxKind.ExtendsKeyword)
          follow(classOfIdentifier(checker, clause.types[0].expression));
      const hostDirectives = propertyOf(decoratorArgOf(node), 'hostDirectives');
      for (const entry of hostDirectives && ts.isArrayLiteralExpression(hostDirectives)
        ? hostDirectives.elements
        : []) {
        const directive = ts.isObjectLiteralExpression(entry) ? propertyOf(entry, 'directive') : entry;
        follow(directive && classOfIdentifier(checker, directive));
      }
    }
    ts.forEachChild(node, visit);
  };
  follow(declaration);

  return [...names].sort();
};

const exportedClassesOf = (checker, entry, lib) =>
  checker
    .getExportsOfModule(checker.getSymbolAtLocation(entry))
    .map((symbol) => (symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol))
    .filter((symbol) => !isInternal(checker, symbol))
    .map((symbol) => symbol.declarations?.find(ts.isClassDeclaration))
    .filter(
      (declaration) =>
        declaration?.getSourceFile().fileName.startsWith(`${lib}/`) &&
        ts.getDecorators(declaration)?.some((decorator) => {
          const call = decorator.expression;

          return ts.isCallExpression(call) && ['Component', 'Directive'].includes(call.expression.getText());
        }),
    );

/** `{ <group>: Set<variable> }`: the public `--et-*` names each folder's stylesheets declare or read. */
const variablesOf = async () => {
  const files = (await readdir(LIB, { withFileTypes: true, recursive: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.css'))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((file) => !/\/(?:stories|testing)\//u.test(file));
  const groups = new Map();

  for (const file of files) {
    const css = (await readFile(file, 'utf8')).replace(/\/\*[\s\S]*?\*\//gu, '');
    const names = groups.get(groupOf(file)) ?? new Set();
    for (const [name] of css.matchAll(/(?<![\w-])--et-[a-z0-9]+(?:-[a-z0-9]+)*(?![\w-])/gu)) names.add(name);
    groups.set(groupOf(file), names);
  }

  return groups;
};

const THEME_COLOUR = /var\(--et-tone-/u;
const CLASS_NAME = /\.([\w-]+)/gu;
const DATA_VALUE = /\[data-([\w-]+)=["']?([^"'\]]+)["']?\]/gu;

const themeColoursOf = async () => {
  const classes = new Set();
  const values = {};
  for (const entry of await readdir(LIB, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.css')) continue;
    const file = join(entry.parentPath, entry.name);
    const own = (values[groupOf(file)] ??= new Set());
    postcss.parse(await readFile(file, 'utf8')).walkDecls(({ value, parent }) => {
      if (!THEME_COLOUR.test(value)) return;
      for (let rule = parent; rule; rule = rule.parent) {
        for (const [, name] of (rule.selector ?? '').matchAll(CLASS_NAME)) classes.add(name);
        for (const [, name, held] of (rule.selector ?? '').matchAll(DATA_VALUE)) own.add(`${name}=${held}`);
      }
    });
  }

  return { classes, values };
};

const movesColour = (declaration, [key, { values }], { classes, values: held }) => {
  const host = propertyOf(decoratorArgOf(declaration), 'host');
  const bound = host && ts.isObjectLiteralExpression(host) ? host.properties : [];
  const own = held[groupOf(declaration.getSourceFile().fileName)] ?? new Set();
  const byHost = bound.some(({ name, initializer }) => {
    const attribute = /^\[attr\.data-([\w-]+)\]$/u.exec(name?.text ?? '')?.[1];

    return (
      attribute &&
      new RegExp(`\\b${key}\\(\\)$`, 'u').test(initializer.text) &&
      values.some((value) => own.has(`${attribute}=${value}`))
    );
  });
  const byClass = [...templateOf(declaration).matchAll(/\[class\.([\w-]+)\]="(\w+)\(\) === '([^']+)'"/gu)].some(
    ([, name, input, value]) => input === key && values.includes(value) && classes.has(name),
  );

  return byHost || byClass;
};

/** The SDK sources as TypeScript reads them: `{ program, checker }`. */
export const sdkProgramOf = () => {
  const program = ts.createProgram([ENTRY_FILE, CORE_ENTRY_FILE], compilerOptionsOf());

  return { program, checker: program.getTypeChecker() };
};

/**
 * Every exported component and directive of `@ethlete/components` with its public inputs, and every public `--et-*`
 * variable, grouped by source folder: `{ sharedVariables, parts: { <folder>: { classes, variables } } }`. The
 * attribute directives of `@ethlete/core` stand in the groups `core/<folder>`, each with `from: '@ethlete/core'`.
 */
export const sdkInputListOf = async ({ program, checker } = sdkProgramOf()) => {
  const classes = exportedClassesOf(checker, program.getSourceFile(ENTRY_FILE), LIB);
  const coreClasses = exportedClassesOf(checker, program.getSourceFile(CORE_ENTRY_FILE), CORE_LIB).filter(
    (declaration) => propertyOf(decoratorArgOf(declaration), 'selector')?.text.startsWith('['),
  );
  const variables = await variablesOf();
  const themeColours = await themeColoursOf();

  const uses = new Map();
  for (const names of variables.values()) for (const name of names) uses.set(name, (uses.get(name) ?? 0) + 1);
  const isShared = (name) => uses.get(name) > SHARED_FROM;

  const parts = {};
  const partOf = (group) => (parts[group] ??= { classes: {}, variables: [] });

  const declarationOf = new Map();
  const addClasses = (declarations, { group, from }) => {
    for (const declaration of declarations.toSorted((a, b) => a.name.text.localeCompare(b.name.text, 'en'))) {
      const selector = propertyOf(decoratorArgOf(declaration), 'selector');
      const slots = slotsOf(declaration);
      const inputs = Object.fromEntries(
        Object.entries(inputsOf(checker, declaration)).map(([key, input]) => {
          if (!input.values || !movesColour(declaration, [key, input], themeColours)) return [key, input];
          const marked = { ...input, movesColour: true };
          memberOf.set(marked, memberOf.get(input));

          return [key, marked];
        }),
      );
      const listed = {
        ...(from ? { from } : {}),
        ...(selector && ts.isStringLiteralLike(selector) ? { selector: selector.text.replace(/\s+/gu, ' ') } : {}),
        ...(holdsContent(checker, declaration) ? { holdsContent: true } : {}),
        ...(hasLook(checker, declaration) ? { hasLook: true } : {}),
        ...(slots.length ? { slots } : {}),
        doc: docOf(checker, checker.getSymbolAtLocation(declaration.name)),
        inputs,
      };
      partOf(group(declaration.getSourceFile().fileName)).classes[declaration.name.text] = listed;
      declarationOf.set(listed, declaration);
    }
  };
  addClasses(classes, { group: groupOf });
  addClasses(coreClasses, { group: (file) => `core/${relative(CORE_LIB, dirname(file))}`, from: '@ethlete/core' });
  // The union members of a type are listed in the order the checker first met them: this look at all sources comes last.
  const creationOnly = creationInputsOf(program, checker);
  for (const { classes: listed } of Object.values(parts)) {
    for (const input of Object.values(listed).flatMap(({ inputs }) => Object.values(inputs)))
      if (creationOnly.has(memberOf.get(input))) input.creationOnly = true;
  }
  for (const [listed, declaration] of declarationOf) {
    const staticAttributes = staticAttributesOf(checker, declaration);
    if (staticAttributes.length) listed.staticAttributes = staticAttributes;
  }
  for (const [group, names] of variables) {
    const own = [...names].filter((name) => !isShared(name)).sort();
    if (own.length) partOf(group).variables = own;
  }

  return {
    sharedVariables: [...uses.keys()].filter(isShared).sort(),
    parts: Object.fromEntries(Object.entries(parts).sort(([a], [b]) => a.localeCompare(b, 'en'))),
  };
};
