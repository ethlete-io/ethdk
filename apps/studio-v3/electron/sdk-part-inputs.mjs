import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const SDK_PART_INPUTS_FILE = fileURLToPath(new URL('../src/app/sdk-parts/inputs.generated.ts', import.meta.url));

const WORKSPACE = fileURLToPath(new URL('../../..', import.meta.url));
const COMPONENTS_DIR = join(WORKSPACE, 'libs/components/src/lib');

export const compilerOptionsOf = () => {
  const file = join(WORKSPACE, 'tsconfig.base.json');
  const { config } = ts.readConfigFile(file, ts.sys.readFile);

  return ts.parseJsonConfigFileContent(config, ts.sys, WORKSPACE, { noEmit: true }, file).options;
};

const classFilesOf = async (names, dir) => {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts'))
    .map((entry) => join(entry.parentPath, entry.name));
  const found = new Map();
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    for (const name of names) if (!found.has(name) && text.includes(`export class ${name}`)) found.set(name, file);
  }
  const missing = names.filter((name) => !found.has(name));
  if (missing.length) throw new Error(`class ${missing.join(', ')} not found under ${dir}`);

  return found;
};

export const decoratorArgOf = (node) => {
  for (const decorator of ts.getDecorators(node) ?? []) {
    const call = decorator.expression;
    const arg = ts.isCallExpression(call) ? call.arguments[0] : undefined;
    if (arg && ts.isObjectLiteralExpression(arg)) return arg;
  }

  return undefined;
};

export const propertyOf = (object, name) =>
  object?.properties.find((property) => ts.isPropertyAssignment(property) && property.name.getText() === name)
    ?.initializer;

export const classOfIdentifier = (checker, identifier) => {
  let symbol = checker.getSymbolAtLocation(identifier);
  if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);

  return symbol?.declarations?.find((declaration) => ts.isClassDeclaration(declaration));
};

export const stringLiteralsOf = (type) =>
  (type.isUnion() ? type.types : [type]).filter((member) => member.isStringLiteral()).map((member) => member.value);

const signalInputOf = (checker, member, where) => {
  const type = checker.getTypeAtLocation(member);
  const brand = type.getProperties().find((property) => property.name.includes('INPUT_SIGNAL_BRAND_WRITE_TYPE'));
  if (!brand) throw new Error(`${where} is not a signal input`);
  const values = stringLiteralsOf(checker.getTypeOfSymbolAtLocation(brand, member));
  if (!values.length) throw new Error(`${where} takes no string literal values`);
  const initial =
    member.initializer && ts.isCallExpression(member.initializer) ? member.initializer.arguments[0] : null;
  const fallback = initial ? stringLiteralsOf(checker.getTypeAtLocation(initial))[0] : undefined;
  if (fallback === undefined || !values.includes(fallback)) throw new Error(`${where} has no string literal default`);

  return { values, fallback };
};

const inputOf = (checker, declaration, name) => {
  const where = `${declaration.name?.text}.${name}`;
  const member = declaration.members.find(
    (candidate) => ts.isPropertyDeclaration(candidate) && candidate.name.getText() === name,
  );
  if (member) return signalInputOf(checker, member, where);
  const hostDirectives = propertyOf(decoratorArgOf(declaration), 'hostDirectives');
  for (const entry of hostDirectives && ts.isArrayLiteralExpression(hostDirectives) ? hostDirectives.elements : []) {
    if (!ts.isObjectLiteralExpression(entry)) continue;
    const inputs = propertyOf(entry, 'inputs');
    const directive = propertyOf(entry, 'directive');
    if (!inputs || !ts.isArrayLiteralExpression(inputs) || !directive) continue;
    for (const mapping of inputs.elements) {
      if (!ts.isStringLiteralLike(mapping)) continue;
      const [inner, outer = inner] = mapping.text.split(':').map((part) => part.trim());
      if (outer !== name) continue;
      const target = classOfIdentifier(checker, directive);
      if (!target) throw new Error(`${where}: host directive ${directive.getText()} not found`);

      return inputOf(checker, target, inner);
    }
  }
  throw new Error(`${where} is no input of the component`);
};

/** `{ <kind>: { <input>: { values, fallback, about? } } }`: each family's inputs as the SDK component types and defaults them. */
export const sdkPartInputsOf = async (families, dir = COMPONENTS_DIR) => {
  const classes = await classFilesOf([...new Set(Object.values(families).map((family) => family.component))], dir);
  const program = ts.createProgram([...new Set(classes.values())], compilerOptionsOf());
  const checker = program.getTypeChecker();
  const declarationOf = (name) =>
    program
      .getSourceFile(classes.get(name))
      .statements.find((node) => ts.isClassDeclaration(node) && node.name?.text === name);

  return Object.fromEntries(
    Object.entries(families).map(([kind, family]) => [
      kind,
      Object.fromEntries(
        Object.entries(family.inputs).map(([name, own]) => {
          const input = inputOf(checker, declarationOf(family.component), name);
          const unknown = Object.keys(own.about ?? {}).filter((value) => !input.values.includes(value));
          if (unknown.length) throw new Error(`${kind}.${name}: about names ${unknown.join(', ')}, not an SDK value`);
          const about = Object.fromEntries(
            input.values.filter((value) => own.about?.[value]).map((value) => [value, own.about[value]]),
          );

          return [name, { ...input, ...(Object.keys(about).length ? { about } : {}) }];
        }),
      ),
    ]),
  );
};

/** The source of `inputs.generated.ts` for `inputs` (from `sdkPartInputsOf`). */
export const sdkPartInputsSourceOf = (inputs) =>
  `// Generated by node apps/studio-v3/electron/sdk-part-hosts.mjs from the SDK component inputs; do not edit.\n\nexport const SDK_PART_INPUTS = ${JSON.stringify(inputs)} as const;\n`;
