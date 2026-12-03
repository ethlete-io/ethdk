import { loadTypeScript, ts } from '../lazy-typescript';

/** An input's declared values, or `null` when its type allows any value. */
export type DeclaredValues = Set<string> | null;

/** Per `et-` selector name of a component or directive, its inputs by template name. */
export type SdkDeclarations = Map<string, Map<string, DeclaredValues>>;

const SIGNAL_TYPES = /(?:^|\.)(?:InputSignal|InputSignalWithTransform|ModelSignal)$/u;
const DECLARATIONS = new Set(['ɵcmp', 'ɵdir']);

const unwrap = (node: ts.TypeNode): ts.TypeNode =>
  loadTypeScript().isParenthesizedTypeNode(node) ? unwrap(node.type) : node;

const queriedName = (node: ts.TypeNode) => {
  const inner = unwrap(node);

  return loadTypeScript().isTypeQueryNode(inner) && loadTypeScript().isIdentifier(inner.exprName)
    ? inner.exprName.text
    : null;
};

const textOf = (name: ts.PropertyName | undefined) =>
  name && (loadTypeScript().isIdentifier(name) || loadTypeScript().isStringLiteral(name)) ? name.text : null;

const selectorNamesOf = (selector: string) =>
  selector
    .split(',')
    .flatMap((part) => [
      ...[...part.matchAll(/\[([\w-]+)\]/gu)].map(([, name]) => name as string),
      ...[...part.trim().matchAll(/^([a-z][\w-]*)/gu)].map(([, name]) => name as string),
    ])
    .filter((name) => name.startsWith('et-'));

const createResolver = (source: ts.SourceFile) => {
  const aliases = new Map<string, ts.TypeNode>();
  const constants = new Map<string, ts.TypeNode>();
  const classes = new Map<string, ts.ClassDeclaration>();

  for (const statement of source.statements) {
    if (loadTypeScript().isTypeAliasDeclaration(statement)) aliases.set(statement.name.text, statement.type);
    else if (loadTypeScript().isClassDeclaration(statement) && statement.name)
      classes.set(statement.name.text, statement);
    else if (loadTypeScript().isVariableStatement(statement))
      for (const declaration of statement.declarationList.declarations)
        if (loadTypeScript().isIdentifier(declaration.name) && declaration.type)
          constants.set(declaration.name.text, declaration.type);
  }

  const valuesOf = (node: ts.TypeNode, depth = 0): DeclaredValues => {
    const type = unwrap(node);

    if (depth > 8) return null;
    if (type.kind === loadTypeScript().SyntaxKind.BooleanKeyword) return new Set(['true', 'false']);
    if (
      type.kind === loadTypeScript().SyntaxKind.UndefinedKeyword ||
      type.kind === loadTypeScript().SyntaxKind.NullKeyword
    )
      return new Set();

    if (loadTypeScript().isLiteralTypeNode(type)) {
      const { literal } = type;

      if (loadTypeScript().isStringLiteral(literal) || loadTypeScript().isNumericLiteral(literal))
        return new Set([literal.text]);
      if (literal.kind === loadTypeScript().SyntaxKind.TrueKeyword) return new Set(['true']);
      if (literal.kind === loadTypeScript().SyntaxKind.FalseKeyword) return new Set(['false']);
      if (literal.kind === loadTypeScript().SyntaxKind.NullKeyword) return new Set();

      return null;
    }

    if (loadTypeScript().isUnionTypeNode(type)) {
      const values = new Set<string>();

      for (const member of type.types) {
        const known = valuesOf(member, depth + 1);

        if (known === null) return null;
        known.forEach((value) => values.add(value));
      }

      return values;
    }

    if (
      loadTypeScript().isTypeReferenceNode(type) &&
      loadTypeScript().isIdentifier(type.typeName) &&
      !type.typeArguments
    ) {
      const alias = aliases.get(type.typeName.text);

      return alias ? valuesOf(alias, depth + 1) : null;
    }

    if (loadTypeScript().isIndexedAccessTypeNode(type)) {
      const object = queriedName(type.objectType);
      const index = unwrap(type.indexType);
      const literal = object === null ? undefined : constants.get(object);

      if (
        literal &&
        loadTypeScript().isTypeLiteralNode(literal) &&
        loadTypeScript().isTypeOperatorNode(index) &&
        index.operator === loadTypeScript().SyntaxKind.KeyOfKeyword &&
        queriedName(index.type) === object
      ) {
        const values = new Set<string>();

        for (const member of literal.members) {
          const known =
            loadTypeScript().isPropertySignature(member) && member.type ? valuesOf(member.type, depth + 1) : null;

          if (known === null) return null;
          known.forEach((value) => values.add(value));
        }

        return values;
      }
    }

    return null;
  };

  const inputValuesOf = (owner: ts.ClassDeclaration, property: string): DeclaredValues => {
    const member = owner.members.find(
      (candidate): candidate is ts.PropertyDeclaration =>
        loadTypeScript().isPropertyDeclaration(candidate) && textOf(candidate.name) === property,
    );
    const type = member?.type;

    if (!type) return null;
    if (loadTypeScript().isTypeReferenceNode(type) && SIGNAL_TYPES.test(type.typeName.getText(source))) {
      const [value] = type.typeArguments ?? [];

      return value ? valuesOf(value) : null;
    }

    return valuesOf(type);
  };

  return { classes, inputValuesOf };
};

const membersOf = (node: ts.TypeNode | undefined) => {
  const type = node ? unwrap(node) : undefined;

  return type && loadTypeScript().isTypeLiteralNode(type)
    ? type.members
    : loadTypeScript().factory.createNodeArray<ts.TypeElement>();
};

const stringPropertyOf = (members: ts.NodeArray<ts.TypeElement>, name: string) => {
  const member = members.find(
    (candidate) => loadTypeScript().isPropertySignature(candidate) && textOf(candidate.name) === name,
  );
  const type = member && loadTypeScript().isPropertySignature(member) && member.type ? unwrap(member.type) : undefined;

  return type && loadTypeScript().isLiteralTypeNode(type) && loadTypeScript().isStringLiteral(type.literal)
    ? type.literal.text
    : null;
};

/**
 * The `et-` components and directives a bundled package declaration file (`.d.ts`) declares, read from their
 * `ɵcmp`/`ɵdir` declarations: each selector name with the inputs it takes, its host directives' too, and each input's
 * declared values.
 */
export const sdkDeclarationsOf = (dts: string): SdkDeclarations => {
  const source = loadTypeScript().createSourceFile('sdk.d.ts', dts, loadTypeScript().ScriptTarget.Latest, true);
  const { classes, inputValuesOf } = createResolver(source);
  const declarations: SdkDeclarations = new Map();

  for (const owner of classes.values()) {
    const declaration = owner.members.find(
      (member): member is ts.PropertyDeclaration =>
        loadTypeScript().isPropertyDeclaration(member) && DECLARATIONS.has(textOf(member.name) ?? ''),
    );
    const type = declaration?.type;

    if (!type || !loadTypeScript().isTypeReferenceNode(type)) continue;

    const [, selectorNode, , inputsNode, , , , , hostNode] = type.typeArguments ?? [];
    const selector = selectorNode && unwrap(selectorNode);

    if (
      !selector ||
      !loadTypeScript().isLiteralTypeNode(selector) ||
      !loadTypeScript().isStringLiteral(selector.literal)
    )
      continue;

    const names = selectorNamesOf(selector.literal.text);

    if (names.length === 0) continue;

    const inputs = new Map<string, DeclaredValues>();

    for (const member of membersOf(inputsNode)) {
      const property = loadTypeScript().isPropertySignature(member) ? textOf(member.name) : null;

      if (property === null || !loadTypeScript().isPropertySignature(member)) continue;

      inputs.set(stringPropertyOf(membersOf(member.type), 'alias') ?? property, inputValuesOf(owner, property));
    }

    const host = hostNode ? unwrap(hostNode) : undefined;

    if (host && loadTypeScript().isTupleTypeNode(host))
      for (const element of host.elements) {
        const members = membersOf(element as ts.TypeNode);
        const directive = members.find(
          (member) => loadTypeScript().isPropertySignature(member) && textOf(member.name) === 'directive',
        );
        const directiveName =
          directive && loadTypeScript().isPropertySignature(directive) && directive.type
            ? queriedName(directive.type)
            : null;
        const hostClass = directiveName === null ? undefined : classes.get(directiveName);
        const forwarded = members.find(
          (member) => loadTypeScript().isPropertySignature(member) && textOf(member.name) === 'inputs',
        );

        if (!forwarded || !loadTypeScript().isPropertySignature(forwarded)) continue;

        for (const input of membersOf(forwarded.type)) {
          const own = loadTypeScript().isPropertySignature(input) ? textOf(input.name) : null;
          const alias = loadTypeScript().isPropertySignature(input) && input.type ? unwrap(input.type) : undefined;

          if (own === null) continue;

          const publicName =
            alias && loadTypeScript().isLiteralTypeNode(alias) && loadTypeScript().isStringLiteral(alias.literal)
              ? alias.literal.text
              : own;
          const hostDeclaration = hostClass?.members.find(
            (member): member is ts.PropertyDeclaration =>
              loadTypeScript().isPropertyDeclaration(member) && DECLARATIONS.has(textOf(member.name) ?? ''),
          )?.type;
          const hostInputs =
            hostDeclaration && loadTypeScript().isTypeReferenceNode(hostDeclaration)
              ? hostDeclaration.typeArguments?.[3]
              : undefined;
          const hostProperty =
            membersOf(hostInputs).find(
              (member) =>
                loadTypeScript().isPropertySignature(member) &&
                (stringPropertyOf(membersOf(member.type), 'alias') ?? textOf(member.name)) === own,
            ) ?? null;
          const property =
            hostProperty && loadTypeScript().isPropertySignature(hostProperty) ? textOf(hostProperty.name) : null;

          inputs.set(publicName, hostClass && property !== null ? inputValuesOf(hostClass, property) : null);
        }
      }

    for (const name of names) declarations.set(name, new Map([...(declarations.get(name) ?? []), ...inputs]));
  }

  return declarations;
};
