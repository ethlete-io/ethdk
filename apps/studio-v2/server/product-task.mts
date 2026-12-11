import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { partSamplesOf, SAMPLE_DATA_DIR, SAMPLE_SHAPES } from './product-samples.mts';

type ShapeField = { name: string; type: string; optional: boolean };

const memberFieldsOf = (members: ts.NodeArray<ts.TypeElement>, source: ts.SourceFile): ShapeField[] =>
  members.flatMap((member) =>
    ts.isPropertySignature(member) && member.type && (ts.isIdentifier(member.name) || ts.isStringLiteral(member.name))
      ? [{ name: member.name.text, type: member.type.getText(source), optional: member.questionToken !== undefined }]
      : [],
  );

/** The exported object shapes of `shapes.ts` (`type X = { ... }` and `interface X { ... }`) with their fields. */
export const shapesOf = (shapesFile: string): Map<string, ShapeField[]> => {
  const shapes = new Map<string, ShapeField[]>();
  if (!existsSync(shapesFile)) return shapes;

  const source = ts.createSourceFile(shapesFile, readFileSync(shapesFile, 'utf8'), ts.ScriptTarget.Latest, true);

  for (const statement of source.statements) {
    if (ts.isInterfaceDeclaration(statement))
      shapes.set(statement.name.text, memberFieldsOf(statement.members, source));
    else if (ts.isTypeAliasDeclaration(statement) && ts.isTypeLiteralNode(statement.type))
      shapes.set(statement.name.text, memberFieldsOf(statement.type.members, source));
  }

  return shapes;
};

const shapesNamedIn = (type: string, shapes: Map<string, ShapeField[]>) =>
  [...shapes.keys()].filter((name) => new RegExp(`\\b${name}\\b`, 'u').test(type));

const shapeLinesOf = (shape: string, shapes: Map<string, ShapeField[]>, seen = new Set<string>()): string[] => {
  const fields = shapes.get(shape);
  if (!fields || seen.has(shape)) return [];

  seen.add(shape);

  return [
    `  ${shape}:`,
    ...fields.map(({ name, type, optional }) => `    ${name}${optional ? '?' : ''}: ${type}`),
    ...fields.flatMap(({ type }) =>
      shapesNamedIn(type, shapes).flatMap((nested) => shapeLinesOf(nested, shapes, seen)),
    ),
  ];
};

const isKnownPart = (designRoot: string, product: string, part: string) => {
  const productDir = join(designRoot, product);

  return existsSync(join(productDir, ...part.split('/'), 'direction.component.ts'));
};

/**
 * What implementing a Studio v2 part in the app takes: its data inputs by name and shape, the fields of each shape, and
 * the rule that sample values and sample media stay in Studio. It reads the product's `sample-data/` contract and never
 * prints a record value or a media path.
 */
export const productTaskOf = (options: {
  designRoot: string;
  product: string;
  part: string;
}): { ok: true; text: string } | { ok: false; error: string } => {
  const { designRoot, product, part } = options;

  if (!/^[\w-]+\/[\w-]+$/u.test(part)) return { ok: false, error: `${part} is not a part: use <layer>/<name>.` };

  if (!isKnownPart(designRoot, product, part))
    return { ok: false, error: `${product} has no merged part ${part} (${part}/direction.component.ts is missing).` };

  const { inputs, problems } = partSamplesOf(designRoot, product, part);
  const shapes = shapesOf(join(designRoot, product, SAMPLE_DATA_DIR, SAMPLE_SHAPES));
  const lines = [`Task: implement ${product}/${part} in the app (Studio v2 part).`, ''];

  if (inputs.length === 0 && problems.length === 0) {
    lines.push('Data inputs: none. The part takes no sample data; build it from its design alone.');
  } else {
    lines.push('Data inputs (the app wires each one from its API or CMS):');
    for (const { input, shape } of inputs) lines.push(`  ${input}: ${shape}`);

    lines.push('', 'Shapes (the fields the app must supply):');
    for (const shape of [...new Set(inputs.map((input) => input.shape))]) {
      const shapeLines = shapeLinesOf(shape, shapes);

      lines.push(
        ...(shapeLines.length ? shapeLines : [`  ${shape}: not declared in ${SAMPLE_DATA_DIR}/${SAMPLE_SHAPES}`]),
      );
    }

    lines.push('', ...problems.map((problem) => `PROBLEM ${problem}`));
  }

  lines.push(
    '',
    'Rules:',
    '  - Each data input above is an app input of the component. The app binds it from the real API or CMS response.',
    '  - Never copy sample values or sample media into app code: no sample titles, texts, numbers or image files, as',
    '    defaults, fallbacks or fixtures. The default of an input is empty or neutral.',
    '  - Studio feeds the samples to the design only. They are not part of the product.',
  );

  return { ok: true, text: lines.filter((line, at) => line !== '' || lines[at - 1] !== '').join('\n') };
};
