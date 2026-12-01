import ts from 'typescript';

const PROPERTY = 'contrast';

type Edit = { start: number; end: number };

const isContrastProperty = (node: ts.ObjectLiteralElementLike): node is ts.PropertyAssignment =>
  ts.isPropertyAssignment(node) &&
  (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
  node.name.text === PROPERTY;

const isDefinePartArgument = (node: ts.Node) => {
  const call = node.parent;

  return (
    ts.isCallExpression(call) &&
    call.arguments[0] === node &&
    ts.isIdentifier(call.expression) &&
    call.expression.text === 'definePart'
  );
};

const lineStartOf = (content: string, position: number) => content.lastIndexOf('\n', position - 1) + 1;

const propertyRange = (content: string, node: ts.PropertyAssignment): Edit => {
  let start = node.getStart();
  let end = node.end;

  if (content[end] === ',') end++;

  const lineStart = lineStartOf(content, start);
  const lineEnd = content.indexOf('\n', end);
  const restOfLine = content.slice(end, lineEnd === -1 ? content.length : lineEnd);

  if (content.slice(lineStart, start).trim() === '' && restOfLine.trim() === '') {
    start = lineStart;
    end = lineEnd === -1 ? content.length : lineEnd + 1;
  }

  return { start, end };
};

const countIdentifier = (file: ts.SourceFile, name: string) => {
  let count = 0;

  const walk = (node: ts.Node) => {
    if (ts.isIdentifier(node) && node.text === name) count++;
    ts.forEachChild(node, walk);
  };

  walk(file);

  return count;
};

const importSpecifierRange = (file: ts.SourceFile, name: string): Edit | null => {
  const content = file.text;

  for (const statement of file.statements) {
    const bindings = ts.isImportDeclaration(statement) ? statement.importClause?.namedBindings : undefined;

    if (!bindings || !ts.isNamedImports(bindings)) continue;

    const index = bindings.elements.findIndex((element) => element.name.text === name);

    if (index === -1) continue;

    const element = bindings.elements[index];

    if (!element) continue;

    const lineStart = lineStartOf(content, element.getStart());
    let end = element.end;

    if (content[end] === ',') end++;

    const lineEnd = content.indexOf('\n', end);
    const aloneOnLine =
      content.slice(lineStart, element.getStart()).trim() === '' &&
      content.slice(end, lineEnd === -1 ? content.length : lineEnd).trim() === '';

    if (aloneOnLine && lineEnd !== -1) return { start: lineStart, end: lineEnd + 1 };

    if (bindings.elements.length === 1) return null;

    const next = bindings.elements[index + 1];
    const start = element.getStart();

    return { start, end: next ? next.getStart() : element.end };
  }

  return null;
};

export const isPartContrastCandidate = (filePath: string) =>
  /\.(ts|mts)$/.test(filePath) && !filePath.endsWith('.d.ts');

/** Returns the content without the `contrast` field of each `definePart` call, or `null` when it holds none. */
export const removePartContrastField = (content: string): string | null => {
  if (!content.includes(PROPERTY) || !content.includes('definePart')) return null;

  const file = ts.createSourceFile('part.ts', content, ts.ScriptTarget.Latest, true);
  const edits: Edit[] = [];
  const dropped: string[] = [];

  const walk = (node: ts.Node) => {
    if (ts.isObjectLiteralExpression(node) && isDefinePartArgument(node)) {
      for (const property of node.properties) {
        if (!isContrastProperty(property)) continue;

        edits.push(propertyRange(content, property));

        if (ts.isIdentifier(property.initializer)) dropped.push(property.initializer.text);
      }
    }

    ts.forEachChild(node, walk);
  };

  walk(file);

  if (edits.length === 0) return null;

  for (const name of new Set(dropped)) {
    const references = dropped.filter((entry) => entry === name).length;

    if (countIdentifier(file, name) - 1 !== references) continue;

    const range = importSpecifierRange(file, name);

    if (range) edits.push(range);
  }

  let next = content;

  for (const { start, end } of edits.sort((a, b) => b.start - a.start)) {
    next = next.slice(0, start) + next.slice(end);
  }

  return next;
};
