import { existsSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { loadTypeScript, ts } from '../../lazy-typescript';
import { rejectionOf, Sketch } from './sketch';
import { SKETCH_FRAME_BUDGET } from './frame-budget';

const AT_REST = 'atRest';
const DESIGN_SYSTEM = '@design-system';

const callsOf = (file: ts.SourceFile, name: string) => {
  const found: ts.CallExpression[] = [];
  const visit = (node: ts.Node) => {
    if (
      loadTypeScript().isCallExpression(node) &&
      loadTypeScript().isIdentifier(node.expression) &&
      node.expression.text === name
    )
      found.push(node);
    else loadTypeScript().forEachChild(node, visit);
  };

  visit(file);

  return found;
};

const fileOf = (source: string) =>
  loadTypeScript().createSourceFile('part.ts', source, loadTypeScript().ScriptTarget.Latest, true);

const designSystemImportOf = (file: ts.SourceFile) =>
  file.statements.find(
    (statement): statement is ts.ImportDeclaration =>
      loadTypeScript().isImportDeclaration(statement) &&
      loadTypeScript().isStringLiteral(statement.moduleSpecifier) &&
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

  if (named && loadTypeScript().isNamedImports(named)) {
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
  const own =
    named && loadTypeScript().isNamedImports(named)
      ? named.elements.find((entry) => entry.name.text === AT_REST)
      : null;

  if (!own || !named || !loadTypeScript().isNamedImports(named)) return body;

  const rest = named.elements.filter((entry) => entry !== own).map((entry) => entry.getText());

  return body.slice(0, named.getStart()) + `{ ${rest.join(', ')} }` + body.slice(named.getEnd());
};

/** `source` with the second argument of its `atRest(...)` wrap set to `asks`; unchanged without a wrap. */
export const withAtRestAsks = (source: string, asks: readonly string[]) => {
  const file = fileOf(source);
  const [wrap] = callsOf(file, AT_REST);
  const inner = wrap?.arguments[0];

  if (!wrap || !inner) return source;

  const call = `${AT_REST}(${inner.getText(file)}${asks.length > 0 ? `, ${JSON.stringify(asks)}` : ''})`;

  return source.slice(0, wrap.getStart(file)) + call + source.slice(wrap.getEnd());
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

/** Sets the asks of the `atRest` wrap in each variant of `round` to `asks`, so `sketch round --asks` changes what it draws. */
export const syncAtRestAsks = (sketch: Sketch, options: { round: string; asks: readonly string[] }) => {
  const { round, asks } = options;

  for (const variant of sketch.variants.filter((entry) => sketch.variantInfo?.[entry]?.round === round))
    targetFilesOf(sketch, variant).forEach((file) => rewrite(file, (source) => withAtRestAsks(source, asks)));
};

/** Removes the `atRest` wrap from the targets of `variants`, which start a later round that draws every state. */
export const dropAtRest = (sketch: Sketch, variants: readonly string[]) => {
  for (const variant of variants) targetFilesOf(sketch, variant).forEach((file) => rewrite(file, withoutAtRest));
};

/**
 * The line `sketch ready` refuses with when a live variant of round 1 of an override with a choice of variants no
 * longer wraps its target in `atRest`, or `null`. The wrap is how round 1 stays at rest plus the `--asks` states.
 */
export const removedAtRestLineOf = (sketch: Sketch): string | null => {
  if (sketch.merge !== 'override' || sketch.variants.length < 2 || sketch.rounds.length > 1) return null;

  const bare = sketch.variants
    .filter((variant) => !rejectionOf(sketch, variant))
    .filter((variant) =>
      targetFilesOf(sketch, variant).some((file) => {
        const source = readFileSync(file, 'utf8');

        return callsOf(fileOf(source), 'definePart').length > 0 && !drawsAtRest(source);
      }),
    );

  return bare.length === 0
    ? null
    : `${sketch.target} ${bare.join(', ')}: the \`atRest(...)\` wrap of round 1 is gone - restore it (the tool added ` +
        `it so round 1 draws rest and the \`--asks\` states only); to draw more states in round 1, list them in its ` +
        `second argument, \`atRest(definePart(...), ["state", ...])\``;
};
