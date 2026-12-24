import { BindingType, LiteralPrimitive, ParenthesizedExpression, Unary } from '@angular/compiler';
import ts from 'typescript';
import { componentTypesOf } from './component-types.mjs';
import { classOf } from './split-class.mjs';

const unset = {};
const expression = { reason: 'expression' };
const lockedInput = { reason: 'locked' };
const scalarOf = (value) => {
  if (value === undefined) return unset;
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value))
    return { value };

  return expression;
};

const defaultOf = (node) => {
  if (!node || (ts.isIdentifier(node) && node.text === 'undefined')) return unset;
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node))
    return defaultOf(node.expression);
  if (ts.isStringLiteralLike(node)) return { value: node.text };
  if (ts.isNumericLiteral(node)) return scalarOf(Number(node.text));
  if (ts.isPrefixUnaryExpression(node) && ts.isNumericLiteral(node.operand)) {
    if (node.operator === ts.SyntaxKind.MinusToken) return scalarOf(-Number(node.operand.text));
    if (node.operator === ts.SyntaxKind.PlusToken) return scalarOf(Number(node.operand.text));
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword)
    return { value: node.kind === ts.SyntaxKind.TrueKeyword };
  if (node.kind === ts.SyntaxKind.NullKeyword) return { value: null };

  return expression;
};

const optionOf = (options, key) =>
  options &&
  ts.isObjectLiteralExpression(options) &&
  options.properties.find((member) => ts.isPropertyAssignment(member) && member.name.getText() === key)?.initializer;

const isListType = (type) => {
  if (ts.isTypeOperatorNode(type) && type.operator === ts.SyntaxKind.ReadonlyKeyword) return isListType(type.type);

  return (
    ts.isArrayTypeNode(type) ||
    ts.isTupleTypeNode(type) ||
    (ts.isTypeReferenceNode(type) && ['Array', 'ReadonlyArray'].includes(type.typeName.getText()))
  );
};

const typePartsOf = (type, aliases, open = new Set()) => {
  if (
    !type ||
    type.kind === ts.SyntaxKind.UndefinedKeyword ||
    (ts.isLiteralTypeNode(type) && type.literal.kind === ts.SyntaxKind.NullKeyword)
  )
    return [];
  if (ts.isUnionTypeNode(type)) return type.types.flatMap((part) => typePartsOf(part, aliases, open));
  if (ts.isParenthesizedTypeNode(type)) return typePartsOf(type.type, aliases, open);
  if (ts.isTypeReferenceNode(type) && !type.typeArguments) {
    const name = type.typeName.getText();
    if (aliases.has(name) && !open.has(name)) return typePartsOf(aliases.get(name), aliases, new Set([...open, name]));
  }

  return [type];
};

const isFree = (type) => [ts.SyntaxKind.UnknownKeyword, ts.SyntaxKind.AnyKeyword].includes(type.kind);
const typeNodeOf = (text) =>
  ts.createSourceFile('typ.ts', `type Typ = ${text};`, ts.ScriptTarget.Latest, true).statements[0].type;
const SCALARS = [ts.SyntaxKind.StringKeyword, ts.SyntaxKind.NumberKeyword, ts.SyntaxKind.BooleanKeyword];
const isScalarType = (type) =>
  SCALARS.includes(type.kind) || (ts.isLiteralTypeNode(type) && !ts.isNoSubstitutionTemplateLiteral(type.literal));

const kindOf = (types, isPicture) => {
  const choices = types.flatMap((type) =>
    ts.isLiteralTypeNode(type) && ts.isStringLiteral(type.literal) ? [type.literal.text] : [],
  );
  if (choices.length && choices.length === types.length) return { kind: 'state', choices: [...new Set(choices)] };
  if (types.some(isListType)) return { kind: 'list' };
  const only = (kind) => types.length && types.every((type) => type.kind === kind);
  if (only(ts.SyntaxKind.BooleanKeyword)) return { kind: 'flag' };
  if (only(ts.SyntaxKind.NumberKeyword)) return { kind: 'value', valueType: 'number' };
  if (isPicture) return { kind: 'picture' };
  if (only(ts.SyntaxKind.StringKeyword)) return { kind: 'text' };

  return { kind: 'value', locked: !types.some((type) => isFree(type) || isScalarType(type)) };
};

export const inputFieldsOf = (html, source, slots) => {
  if (!source) return [];
  const file = ts.createSourceFile('baustein.ts', source, ts.ScriptTarget.Latest, true);
  const aliases = new Map(
    file.statements
      .filter((node) => ts.isTypeAliasDeclaration(node) && !node.typeParameters)
      .map(({ name, type }) => [name.text, type]),
  );
  const stored = new Map((Array.isArray(slots) ? slots : []).map((slot) => [slot?.name, slot]));
  const inputNames = new Set(['input', 'model']);
  const members = classOf(file)?.members ?? [];
  const read = componentTypesOf({
    html,
    slots: members.flatMap(({ name }) =>
      name && ts.isIdentifier(name) ? [stored.get(name.text) ?? { name: name.text, type: 'value' }] : [],
    ),
  });

  return members.flatMap((member) => {
    const { name, initializer } = member;
    if (!name || !ts.isIdentifier(name) || !initializer || !ts.isCallExpression(initializer)) return [];
    const key = name.text;
    const call = initializer.expression;
    const required = ts.isPropertyAccessExpression(call) && call.name.text === 'required';
    const callee = (required ? call.expression : call).getText();
    if (callee === 'output') {
      const alias = optionOf(initializer.arguments[0], 'alias');

      return [
        { definition: { key: alias && ts.isStringLiteralLike(alias) ? alias.text : key, kind: 'event' }, start: unset },
      ];
    }
    if (!inputNames.has(callee)) return [];
    const [first, second] = initializer.arguments;
    const options = required ? first : second;
    const ownDefault = required ? undefined : first;
    const alias = optionOf(options, 'alias');
    const start = defaultOf(ownDefault);
    const slot = stored.get(key);

    const declared = typePartsOf(initializer.typeArguments?.[0], aliases).filter((type) => !isFree(type));
    const inferred =
      ownDefault && ts.isArrayLiteralExpression(ownDefault)
        ? 'unknown[]'
        : ['string', 'number', 'boolean'].find((type) => type === typeof start.value);
    const { type, isPicture } = read.get(key);
    const { locked, ...kind } = kindOf(
      declared.length ? declared : typePartsOf(typeNodeOf(inferred ?? type), aliases),
      isPicture,
    );

    return [
      {
        definition: { key: alias && ts.isStringLiteralLike(alias) ? alias.text : key, ...kind },
        locked: locked || optionOf(options, 'transform') || slot?.type === 'class',
        start,
      },
    ];
  });
};

const boundValueOf = (ast) => {
  if (ast instanceof ParenthesizedExpression) return boundValueOf(ast.expression);
  if (ast instanceof LiteralPrimitive) return scalarOf(ast.value);
  if (ast instanceof Unary && ast.expr instanceof LiteralPrimitive && typeof ast.expr.value === 'number')
    return scalarOf(ast.operator === '-' ? -ast.expr.value : ast.expr.value);

  return expression;
};

export const inputValuesAt = (fields, { attributes, inputs }) =>
  Object.fromEntries(
    fields.flatMap(({ definition: { key, kind, choices, valueType }, locked, start }) => {
      if (kind === 'list' || kind === 'event') return [];
      if (locked) return [[key, lockedInput]];
      const bound = inputs.find(
        ({ name, type }) => name === key && [BindingType.Property, BindingType.TwoWay].includes(type),
      );
      const staticValue = attributes.find(({ name }) => name === key);
      const found = bound
        ? bound.type === BindingType.Property
          ? boundValueOf(bound.value.ast)
          : expression
        : staticValue
          ? { value: staticValue.value }
          : start;
      const { value } = found;
      const fits =
        value === undefined ||
        value === null ||
        (kind === 'state'
          ? choices.includes(value)
          : kind === 'flag'
            ? typeof value === 'boolean'
            : kind === 'picture' || kind === 'text'
              ? typeof value === 'string'
              : valueType === 'number'
                ? typeof value === 'number'
                : true);

      return [[key, fits ? found : expression]];
    }),
  );
