import { existsSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import ts from 'typescript';
import { Sketch } from './sketch';
import { SKETCH_FRAME_BUDGET } from './frame-budget';

const AT_REST = 'atRest';
const DESIGN_SYSTEM = '@design-system';

const callsOf = (file: ts.SourceFile, name: string) => {
  const found: ts.CallExpression[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name)
      found.push(node);
    else ts.forEachChild(node, visit);
  };

  visit(file);

  return found;
};

const fileOf = (source: string) => ts.createSourceFile('part.ts', source, ts.ScriptTarget.Latest, true);

const designSystemImportOf = (file: ts.SourceFile) =>
  file.statements.find(
    (statement): statement is ts.ImportDeclaration =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === DESIGN_SYSTEM,
  );

/** Whether a part file draws only at rest, as `withAtRest` wrote it. */
export const drawsAtRest = (source: string) => callsOf(fileOf(source), AT_REST).length > 0;

/** `source` with its `definePart(...)` wrapped in `atRest(..., asks)`; `null` when it holds no `definePart` call. */
export const withAtRest = (source: string, asks: readonly string[]): string | null => {
  const file = fileOf(source);
  const [definition] = callsOf(file, 'definePart');

  if (!definition || drawsAtRest(source)) return definition ? source : null;

  const named = designSystemImportOf(file)?.importClause?.namedBindings;
  const call = definition.getText(file);
  const wrapped = `${AT_REST}(${call}${asks.length > 0 ? `, ${JSON.stringify(asks)}` : ''})`;
  const body = source.slice(0, definition.getStart(file)) + wrapped + source.slice(definition.getEnd());

  if (named && ts.isNamedImports(named)) {
    const last = named.elements[named.elements.length - 1];

    return last ? body.slice(0, last.getEnd()) + `, ${AT_REST}` + body.slice(last.getEnd()) : body;
  }

  return `import { ${AT_REST} } from '${DESIGN_SYSTEM}';\n${body}`;
};

/** `source` without the `atRest(...)` wrap `withAtRest` added, so the part draws every state again. */
export const withoutAtRest = (source: string) => {
  const file = fileOf(source);
  const [wrap] = callsOf(file, AT_REST);
  const inner = wrap?.arguments[0];

  if (!wrap || !inner) return source;

  const body = source.slice(0, wrap.getStart(file)) + inner.getText(file) + source.slice(wrap.getEnd());
  const named = designSystemImportOf(fileOf(body))?.importClause?.namedBindings;
  const own = named && ts.isNamedImports(named) ? named.elements.find((entry) => entry.name.text === AT_REST) : null;

  if (!own || !named || !ts.isNamedImports(named)) return body;

  const rest = named.elements.filter((entry) => entry !== own).map((entry) => entry.getText());

  return body.slice(0, named.getStart()) + `{ ${rest.join(', ')} }` + body.slice(named.getEnd());
};

/** Why round 1 of an override with `variants` and `asks` passes the frame budget, or `null` when it fits. */
export const overrideBudgetProblemOf = (options: { variants: readonly string[]; asks: readonly string[] }) => {
  const frames = options.variants.length * (1 + options.asks.length);

  return frames <= SKETCH_FRAME_BUDGET
    ? null
    : `round 1 of an override draws ${frames} frames (${options.variants.length} variants x ${1 + options.asks.length} states: rest and --asks ${options.asks.join(',')}), past the budget of ${SKETCH_FRAME_BUDGET} - pass fewer --asks or fewer --variants`;
};

const targetFilesOf = (sketch: Sketch, variant: string) =>
  sketch.targets
    .map((part) => resolve(sketch.dir, variant, part, `${part.split('/').pop() ?? ''}.ts`))
    .filter((file) => existsSync(file));

const rewrite = (file: string, change: (source: string) => string | null) => {
  const source = readFileSync(file, 'utf8');
  const next = change(source);

  if (next !== null && next !== source) writeFileSync(file, next, 'utf8');
};

/**
 * Wraps each target of each variant of a new override sketch with a choice of variants in `atRest`, so round 1 draws
 * rest and `asks` only. A one-variant override has nothing to pick and keeps every state.
 */
export const seedOverrideAtRest = (sketch: Sketch, asks: readonly string[]) => {
  if (sketch.merge !== 'override' || sketch.variants.length < 2) return;

  for (const variant of sketch.variants)
    targetFilesOf(sketch, variant).forEach((file) => rewrite(file, (source) => withAtRest(source, asks)));
};

/** Removes the `atRest` wrap from the targets of `variants`, which start a later round that draws every state. */
export const dropAtRest = (sketch: Sketch, variants: readonly string[]) => {
  for (const variant of variants) targetFilesOf(sketch, variant).forEach((file) => rewrite(file, withoutAtRest));
};
