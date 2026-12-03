import { existsSync, readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { loadTypeScript, ts } from '../lazy-typescript';
import { InputInitial } from './dropped-props';
import { sourceFileOf } from './ts-source';

type Compiler = typeof import('@angular/compiler', { with: { 'resolution-mode': 'import' } });

const UNKNOWN = Symbol('unknown');

const TEMPLATE_TYPE = /\bTemplateRef\b/u;

type Value = unknown;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const literalValueOf = (expression: ts.Expression | undefined | null): Value => {
  if (expression === undefined) return undefined;
  if (expression === null) return UNKNOWN;
  if (loadTypeScript().isStringLiteralLike(expression)) return expression.text;
  if (loadTypeScript().isNumericLiteral(expression)) return Number(expression.text);
  if (expression.kind === loadTypeScript().SyntaxKind.TrueKeyword) return true;
  if (expression.kind === loadTypeScript().SyntaxKind.FalseKeyword) return false;
  if (expression.kind === loadTypeScript().SyntaxKind.NullKeyword) return null;
  if (loadTypeScript().isIdentifier(expression) && expression.text === 'undefined') return undefined;
  if (loadTypeScript().isArrayLiteralExpression(expression) && expression.elements.length === 0) return [];

  return UNKNOWN;
};

/** The template of the source's `@Component` decorator: its inline `template`, or the file its `templateUrl` names. */
export const componentTemplateOf = (file: string): string | null => {
  const text = readFileSync(file, 'utf8');
  let found: string | null = null;
  const visit = (node: ts.Node) => {
    if (found === null && loadTypeScript().isPropertyAssignment(node) && loadTypeScript().isIdentifier(node.name)) {
      const value = node.initializer;

      if (node.name.text === 'template' && loadTypeScript().isStringLiteralLike(value)) found = value.text;
      if (node.name.text === 'templateUrl' && loadTypeScript().isStringLiteralLike(value)) {
        const path = resolve(dirname(file), value.text);

        found = existsSync(path) ? readFileSync(path, 'utf8') : null;
      }
    }

    loadTypeScript().forEachChild(node, visit);
  };

  visit(sourceFileOf(text));

  return found;
};

const evaluatorOf = (compiler: Compiler, read: (member: string) => Value) => {
  const evaluate = (node: unknown): Value => {
    if (node instanceof compiler.ASTWithSource) return evaluate(node.ast);
    if (node instanceof compiler.ParenthesizedExpression) return evaluate(node.expression);
    if (node instanceof compiler.LiteralPrimitive) return node.value;
    if (node instanceof compiler.PrefixNot) {
      const value = evaluate(node.expression);

      return value === UNKNOWN ? UNKNOWN : !value;
    }
    if (node instanceof compiler.Call) {
      const callee = node.receiver;

      return node.args.length === 0 &&
        callee instanceof compiler.PropertyRead &&
        (callee.receiver instanceof compiler.ImplicitReceiver || callee.receiver instanceof compiler.ThisReceiver)
        ? read(callee.name)
        : UNKNOWN;
    }
    if (node instanceof compiler.PropertyRead || node instanceof compiler.SafePropertyRead) {
      if (node.receiver instanceof compiler.ImplicitReceiver) return UNKNOWN;

      const owner = evaluate(node.receiver);

      if (owner === UNKNOWN) return UNKNOWN;
      if (owner === null || owner === undefined) return node instanceof compiler.SafePropertyRead ? undefined : UNKNOWN;

      return isRecord(owner) ? owner[node.name] : UNKNOWN;
    }
    if (node instanceof compiler.Binary) {
      const left = evaluate(node.left);
      const right = evaluate(node.right);

      switch (node.operation) {
        case '&&':
          return (left !== UNKNOWN && !left) || (right !== UNKNOWN && !right)
            ? false
            : left === UNKNOWN || right === UNKNOWN
              ? UNKNOWN
              : right;
        case '||':
          return (left !== UNKNOWN && left) || (right !== UNKNOWN && right)
            ? true
            : left === UNKNOWN || right === UNKNOWN
              ? UNKNOWN
              : right;
        case '===':
        case '==':
          return left === UNKNOWN || right === UNKNOWN ? UNKNOWN : left === right;
        case '!==':
        case '!=':
          return left === UNKNOWN || right === UNKNOWN ? UNKNOWN : left !== right;
        default:
          return UNKNOWN;
      }
    }

    return UNKNOWN;
  };

  return evaluate;
};

type Condition = { ast: unknown; negate: boolean };

type Branch = { label: string; path: Condition[] };

const CHILD_KEYS = ['children', 'cases', 'empty', 'placeholder', 'loading', 'error'] as const;

const branchesOf = (compiler: Compiler, scope: { nodes: unknown[]; path: Condition[] }): Branch[] =>
  scope.nodes.flatMap((node): Branch[] => {
    if (node instanceof compiler.TmplAstIfBlock) {
      const first = node.branches[0]?.expression;
      const earlier: Condition[] = [];

      const head = `@if (${first instanceof compiler.ASTWithSource ? (first.source ?? '') : ''})`;

      return node.branches.flatMap((branch, index) => {
        const label =
          branch.expression instanceof compiler.ASTWithSource
            ? `${index === 0 ? '@if' : `${head} @else if`} (${branch.expression.source ?? ''})`
            : `${head} @else`;
        const path = [
          ...scope.path,
          ...earlier,
          ...(branch.expression ? [{ ast: branch.expression, negate: false }] : []),
        ];

        if (branch.expression) earlier.push({ ast: branch.expression, negate: true });

        return [{ label, path }, ...branchesOf(compiler, { nodes: branch.children, path })];
      });
    }
    if (!isRecord(node)) return [];

    return CHILD_KEYS.flatMap((key) => {
      const value = node[key];
      const nodes = Array.isArray(value) ? value : isRecord(value) ? [value] : [];

      return branchesOf(compiler, { nodes, path: scope.path });
    });
  });

/**
 * `STATE-UNDESIGNED`: the `@if` and `@else` branches of an app component template that no design state takes. A branch
 * counts as taken when some state, with its props as the component's inputs and the other inputs at their literal
 * defaults, makes every condition on its path true or leaves one undecidable (a computed, a loop variable).
 */
export const undesignedBranchesOf = (options: {
  compiler: Compiler;
  template: string;
  inputs: ReadonlyMap<string, InputInitial>;
  states: Record<string, unknown>;
  sampled?: readonly string[];
}): string[] => {
  const { compiler, template, inputs, states, sampled = [] } = options;
  const parsed = compiler.parseTemplate(template, 'template.html', {});

  if (parsed.errors?.length) return [];

  const props = Object.values(states).filter(isRecord);

  if (props.length === 0) return [];

  const evaluators = props.map((state) =>
    evaluatorOf(compiler, (member) => {
      const input = inputs.get(member);

      if (!input || TEMPLATE_TYPE.test(input.type ?? '')) return UNKNOWN;
      if (input.input in state) return state[input.input];

      return sampled.includes(input.input) ? UNKNOWN : literalValueOf(input.initial);
    }),
  );
  const taken = (branch: Branch, evaluate: (node: unknown) => Value) =>
    branch.path.every(({ ast, negate }) => {
      const value = evaluate(ast);

      return value === UNKNOWN || (negate ? !value : !!value);
    });

  return [
    ...new Set(
      branchesOf(compiler, { nodes: parsed.nodes, path: [] })
        .filter((branch) => !evaluators.some((evaluate) => taken(branch, evaluate)))
        .map(({ label }) => label),
    ),
  ];
};

const kebabOf = (name: string) => name.replace(/([a-z0-9])([A-Z])/gu, '$1-$2').toLowerCase();

const declaredValuesOf = (type: string | null): Value[] => {
  if (type === null) return [];

  const alias = sourceFileOf(`type Input = ${type};`).statements[0];

  if (!alias || !loadTypeScript().isTypeAliasDeclaration(alias)) return [];

  const members = loadTypeScript().isUnionTypeNode(alias.type) ? alias.type.types : [alias.type];

  return members.flatMap((member): Value[] => {
    if (member.kind === loadTypeScript().SyntaxKind.BooleanKeyword) return [true, false];
    if (member.kind === loadTypeScript().SyntaxKind.UndefinedKeyword) return [undefined];

    return loadTypeScript().isLiteralTypeNode(member) ? [literalValueOf(member.literal)] : [];
  });
};

/** A state and the app harness props that take its branch. */
export type MissingState = { state: string; props: Record<string, unknown> };

/**
 * Drives the branch with the live inputs when available, or with a design state's inputs. Returns null when the
 * branch cannot be driven with values from those inputs or the input declarations.
 */
export const missingStateOf = (options: {
  compiler: Compiler;
  template: string;
  inputs: ReadonlyMap<string, InputInitial>;
  states: Record<string, unknown>;
  branch: string;
  liveProps?: Record<string, unknown>;
}): MissingState | null => {
  const { compiler, template, inputs, states, branch, liveProps } = options;
  const parsed = compiler.parseTemplate(template, 'template.html', {});
  const found = parsed.errors?.length
    ? undefined
    : branchesOf(compiler, { nodes: parsed.nodes, path: [] }).find(({ label }) => label === branch);
  const authored = Object.values(states).filter(isRecord);

  if (!found || authored.length === 0) return null;

  const valueOf = (props: Record<string, unknown>, input: InputInitial) =>
    Object.prototype.hasOwnProperty.call(props, input.input) ? props[input.input] : literalValueOf(input.initial);
  const takesBranch = (props: Record<string, unknown>) => {
    const evaluate = evaluatorOf(compiler, (member) => {
      const input = inputs.get(member);

      return input ? valueOf(props, input) : UNKNOWN;
    });

    return found.path.every(({ ast, negate }) => {
      const value = evaluate(ast);

      return value !== UNKNOWN && Boolean(value) !== negate;
    });
  };
  const base = liveProps ?? authored.find(takesBranch) ?? authored[0];
  const props: Record<string, unknown> = { ...base };
  let named: string | null = null;
  const inputOf = (node: unknown) => {
    const callee = node instanceof compiler.Call && node.args.length === 0 ? node.receiver : null;

    return callee instanceof compiler.PropertyRead &&
      (callee.receiver instanceof compiler.ImplicitReceiver || callee.receiver instanceof compiler.ThisReceiver)
      ? inputs.get(callee.name)
      : undefined;
  };
  const solve = (node: unknown, want: boolean): boolean => {
    if (node instanceof compiler.ASTWithSource || node instanceof compiler.ParenthesizedExpression)
      return solve(node instanceof compiler.ASTWithSource ? node.ast : node.expression, want);
    if (node instanceof compiler.PrefixNot) return solve(node.expression, !want);
    if (node instanceof compiler.Binary && (node.operation === '&&' || node.operation === '||'))
      return (node.operation === '&&') === want && solve(node.left, want) && solve(node.right, want);
    if (node instanceof compiler.Binary && want && (node.operation === '===' || node.operation === '==')) {
      const input = inputOf(node.left);

      if (!input || !(node.right instanceof compiler.LiteralPrimitive)) return false;

      props[input.input] = node.right.value;
      named = input.input;

      return true;
    }

    const input = inputOf(node);

    if (!input || TEMPLATE_TYPE.test(input.type ?? '')) return false;

    const initial = literalValueOf(input.initial);
    const values = [
      valueOf(props, input),
      ...authored.map((state) => valueOf(state, input)),
      initial,
      ...(typeof initial === 'boolean' && input.type === null ? [true, false] : declaredValuesOf(input.type)),
    ];
    const index = values.findIndex((value) => value !== UNKNOWN && Boolean(value) === want);

    if (index === -1) return false;

    props[input.input] = values[index];
    if (want) named = input.input;

    return true;
  };

  if (!found.path.every(({ ast, negate }) => solve(ast, !negate)) || named === null) return null;
  if (!takesBranch(props)) return null;

  const name = kebabOf(named);

  return { state: name in states ? `${name}-built` : name, props };
};

export const undesignedBranchMessageOf = (branch: string, component: string) =>
  `${branch} in ${component} renders something no design state draws - draw a state for it: design check and design serve open the missing-state sketch with the built look as its variant, and the hit waits for the pick while it is open`;

/** Loads `@angular/compiler` from the checkout, or answers `null` when it is not installed. */
export const angularCompilerOf = async (): Promise<Compiler | null> => import('@angular/compiler').catch(() => null);
