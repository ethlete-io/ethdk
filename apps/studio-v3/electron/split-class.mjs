import ts from 'typescript';

const SIGNALS = new Set(['signal', 'computed', 'linkedSignal', 'input', 'model', 'toSignal']);
const VIEW_QUERIES = new Set(['viewChild', 'viewChildren']);
const VIEW_QUERY_DECORATORS = new Set(['ViewChild', 'ViewChildren']);
const PLAIN_NODES = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateExpression,
  ts.SyntaxKind.NumericLiteral,
  ts.SyntaxKind.TrueKeyword,
  ts.SyntaxKind.FalseKeyword,
  ts.SyntaxKind.NullKeyword,
  ts.SyntaxKind.PrefixUnaryExpression,
  ts.SyntaxKind.ArrayLiteralExpression,
  ts.SyntaxKind.ObjectLiteralExpression,
  ts.SyntaxKind.NewExpression,
]);

const nameOf = ({ name }) => (name && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : null);

const some = (node, test, isOpen = () => true) => {
  let isFound = false;
  const visit = (child) => {
    isFound ||= test(child);
    if (!isFound && isOpen(child)) ts.forEachChild(child, visit);
  };
  ts.forEachChild(node, visit);

  return isFound;
};

/** The name a call goes to: `signal(…)` and `model.required(…)` read as `signal` and `model`. */
const calleeOf = (node) => {
  if (!node || !ts.isCallExpression(node)) return null;
  const { expression } = node;
  if (ts.isIdentifier(expression)) return expression.text;

  return ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.expression)
    ? expression.expression.text
    : null;
};

const valueOf = (node) => {
  let value = node;
  while (value && (ts.isAsExpression(value) || ts.isParenthesizedExpression(value) || ts.isSatisfiesExpression(value)))
    value = value.expression;

  return value;
};

/** The class of a source file that its template belongs to: `className`, else an exported one before one that is not (a dialog's component), else a component, else the first. */
export const classOf = (file, className = null) => {
  const classes = file.statements.filter(ts.isClassDeclaration);
  const isComponent = (node) =>
    (ts.getDecorators(node) ?? []).some(({ expression }) => calleeOf(expression) === 'Component');
  const exported = classes.filter((node) => ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Export);

  return (
    classes.find(({ name }) => className !== null && name?.text === className) ??
    exported.find(isComponent) ??
    exported[0] ??
    classes.find(isComponent) ??
    classes[0]
  );
};

const methodOf = (node) => {
  const parameters = node.parameters.filter(({ name }) => name.getText() !== 'this');
  const isArguments = (child) => ts.isIdentifier(child) && child.text === 'arguments';
  if (parameters.some(({ dotDotDotToken }) => dotDotDotToken) || some(node, isArguments))
    return { kind: 'open method', parameters: 0 };

  return { kind: 'method', parameters: parameters.length };
};

const fieldOf = (node) => {
  const value = valueOf(node.initializer);
  if (value && ts.isFunctionExpression(value)) return { kind: 'function' };
  if (calleeOf(value) === 'injectStudioRows') return { kind: 'rows' };
  if (SIGNALS.has(calleeOf(value))) return { kind: 'signal' };

  if (!value) return { kind: 'plain', isEmpty: true };

  return { kind: PLAIN_NODES.has(value.kind) ? 'plain' : 'unknown' };
};

const queryOf = (argument) => (argument && ts.isStringLiteralLike(argument) ? argument.text : null);

/**
 * What a template can read from the class of its page: `members` per name (`kind`, the number of `parameters` of a method, `isWritten` when
 * the class sets the field), and `queries`, the `#ref` names its view queries look for, `null` for a query by class.
 */
export function readClass(source) {
  const members = new Map();
  const queries = [];
  const file = ts.createSourceFile('page.component.ts', source ?? '', ts.ScriptTarget.Latest, true);
  const declared = classOf(file);
  if (!declared) return { members, queries };

  for (const node of declared.members) {
    const name = nameOf(node);
    if (ts.isConstructorDeclaration(node) || name === null) continue;
    if (ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Static) continue;
    if (ts.isMethodDeclaration(node) && node.body) members.set(name, methodOf(node));
    else if (ts.isAccessor(node)) members.set(name, { kind: 'accessor' });
    else if (ts.isPropertyDeclaration(node)) {
      members.set(name, fieldOf(node));
      const value = valueOf(node.initializer);
      if (VIEW_QUERIES.has(calleeOf(value))) queries.push(queryOf(value.arguments[0]));
    }
    for (const { expression } of ts.getDecorators(node) ?? [])
      if (VIEW_QUERY_DECORATORS.has(calleeOf(expression))) queries.push(queryOf(expression.arguments[0]));
  }

  const written = new Set();
  let isAnyWritten = false;
  const readTargets = (node) => {
    if (ts.isPropertyAccessExpression(node) && node.expression.kind === ts.SyntaxKind.ThisKeyword)
      written.add(node.name.text);
    ts.forEachChild(node, readTargets);
  };
  const visit = (node) => {
    if (ts.isBinaryExpression(node) && ts.isAssignmentOperator(node.operatorToken.kind)) readTargets(node.left);
    if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) {
      const { operator } = node;
      if (operator === ts.SyntaxKind.PlusPlusToken || operator === ts.SyntaxKind.MinusMinusToken)
        readTargets(node.operand);
    }
    if (ts.isForOfStatement(node) || ts.isForInStatement(node)) readTargets(node.initializer);
    if (node.kind === ts.SyntaxKind.ThisKeyword && !ts.isPropertyAccessExpression(node.parent)) isAnyWritten = true;
    ts.forEachChild(node, visit);
  };
  visit(declared);
  for (const [name, member] of members) {
    member.isWritten = isAnyWritten || written.has(name);
    // The class can fill an empty field with a signal.
    if (member.isEmpty && member.isWritten) member.kind = 'unknown';
  }

  return { members, queries };
}
