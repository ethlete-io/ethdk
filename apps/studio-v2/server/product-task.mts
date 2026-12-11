import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import { mergedPartUsersOf, partImportPathOf } from './merged-parts.mts';
import { partSamplesOf, SAMPLE_DATA_DIR, SAMPLE_SHAPES } from './product-samples.mts';
import { productWidthsLineOf, productWidthsOf } from './product-widths.mts';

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

const openSketchOf = (designRoot: string, product: string, part: string) => {
  const sketches = join(designRoot, product, 'sketches');
  if (!existsSync(sketches)) return null;

  return (
    readdirSync(sketches, { withFileTypes: true }).find((entry) => {
      const file = join(sketches, entry.name, 'sketch.json');
      if (!entry.isDirectory() || !existsSync(file)) return false;
      try {
        return (JSON.parse(readFileSync(file, 'utf8')) as { target?: unknown }).target === part;
      } catch {
        return false;
      }
    })?.name ?? null
  );
};

const SKIPPED_APP_DIRS = new Set(['node_modules', 'dist', 'tmp', 'coverage']);

const appSourceFilesOf = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name.startsWith('.') || SKIPPED_APP_DIRS.has(entry.name) ? [] : appSourceFilesOf(path);
    return /\.(ts|html)$/u.test(entry.name) && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });

const appFilesNamingOf = (root: string, part: string) => {
  const name = part.split('/').pop() ?? part;
  const naming = new RegExp(`${partImportPathOf(part)}\\b|(?<!\\w)${name}(?![\\w-])`, 'u');

  return ['apps', 'libs', 'src']
    .map((dir) => join(root, dir))
    .filter((dir) => existsSync(dir))
    .flatMap(appSourceFilesOf)
    .filter((file) => naming.test(readFileSync(file, 'utf8')))
    .map((file) => relative(root, file).split(sep).join('/'));
};

const LOCAL_SOURCE_SUFFIXES = ['', '.ts', '/index.ts'];

const localFileOf = (from: string, specifier: string) => {
  if (!specifier.startsWith('.')) return null;

  const base = resolve(dirname(from), specifier.split('?')[0] ?? '');

  return LOCAL_SOURCE_SUFFIXES.map((suffix) => base + suffix).find(
    (file) => existsSync(file) && statSync(file).isFile(),
  );
};

const stringsOf = (node: ts.Expression | undefined): string[] =>
  !node
    ? []
    : ts.isStringLiteralLike(node)
      ? [node.text]
      : ts.isArrayLiteralExpression(node)
        ? node.elements.flatMap((element) => stringsOf(element))
        : [];

/**
 * The files of a part: its component, the template and style files it names, and the relative imports it pulls in
 * (a `shared/` helper), followed through the imported sources. Files in `sample-data/` never count.
 */
export const partFilesOf = (componentFile: string, sampleDir: string): string[] => {
  const found = new Set<string>();
  const visit = (file: string) => {
    if (found.has(file) || file.startsWith(sampleDir + sep)) return;

    found.add(file);
    if (!file.endsWith('.ts')) return;

    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visitNode = (node: ts.Node) => {
      if (
        ts.isImportDeclaration(node) &&
        ts.isStringLiteralLike(node.moduleSpecifier) &&
        !node.importClause?.isTypeOnly
      ) {
        const local = localFileOf(file, node.moduleSpecifier.text);
        if (local) visit(local);
      }
      if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name)) {
        const wanted = ['templateUrl', 'styleUrl', 'styleUrls'].includes(node.name.text);
        for (const path of wanted ? stringsOf(node.initializer) : []) {
          const local = localFileOf(file, path.startsWith('.') ? path : './' + path);
          if (local) visit(local);
        }
      }
      ts.forEachChild(node, visitNode);
    };

    visitNode(source);
  };

  visit(componentFile);

  return [...found];
};

const repoRootOf = (designRoot: string) =>
  basename(designRoot) === 'design' && basename(dirname(designRoot)) === '.ethlete'
    ? dirname(dirname(designRoot))
    : designRoot;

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

  if (!isKnownPart(designRoot, product, part)) {
    const sketch = openSketchOf(designRoot, product, part);

    return {
      ok: false,
      error: sketch
        ? `${part} ist noch eine offene Skizze (sketches/${sketch}): erst in Studio mergen.`
        : `${product} hat keinen gemergten Teil ${part} (${part}/direction.component.ts fehlt).`,
    };
  }

  const { inputs, problems } = partSamplesOf(designRoot, product, part);
  const shapes = shapesOf(join(designRoot, product, SAMPLE_DATA_DIR, SAMPLE_SHAPES));
  const lines = [`Task: implement ${product}/${part} in the app (Studio v2 part).`, ''];
  const root = repoRootOf(designRoot);
  const files = partFilesOf(
    join(designRoot, product, ...part.split('/'), 'direction.component.ts'),
    join(designRoot, product, SAMPLE_DATA_DIR),
  );

  lines.push(
    'Design files of the part (port their markup and styles into the app component, never import from .ethlete/design):',
    ...files.map((file) => `  ${relative(root, file).split(sep).join('/')}`),
    '',
  );

  if (inputs.length === 0 && problems.length === 0) {
    lines.push('Data inputs: none. The part takes no sample data; build it from its design alone.');
  } else {
    lines.push('Data inputs (the app wires each one from its API or CMS):');
    for (const { input, shape, list } of inputs) lines.push(`  ${input}: ${list ? `${shape}[]` : shape}`);

    lines.push('', 'Shapes (the fields the app must supply):');
    for (const shape of [...new Set(inputs.map((input) => input.shape))]) {
      const shapeLines = shapeLinesOf(shape, shapes);

      lines.push(
        ...(shapeLines.length ? shapeLines : [`  ${shape}: not declared in ${SAMPLE_DATA_DIR}/${SAMPLE_SHAPES}`]),
      );
    }

    lines.push('', ...problems.map((problem) => `PROBLEM ${problem}`));
  }

  const users = mergedPartUsersOf(designRoot, product).get(part) ?? [];
  const appFiles = appFilesNamingOf(root, part);

  lines.push(
    '',
    users.length
      ? `Wiring (used in the design by): ${users.join(', ')}. Render it in the app component of each.`
      : 'Wiring: no merged part uses it in the design.',
    ...(appFiles.length ? appFiles.map((file) => `App: ${file}`) : ['App: noch keine App-Komponente']),
    '',
    `Compare: open ${product}:${part} in Studio (et design studio) and match each case` +
      (part.startsWith('pages/') ? ` at ${productWidthsLineOf(productWidthsOf(designRoot, product))}.` : '.'),
  );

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
