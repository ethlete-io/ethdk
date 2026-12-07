import { readFileSync } from 'fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'path';
import { loadTypeScript, ts } from '../../lazy-typescript';
import { sourceFileOf as resolveSourceFile } from '../../vite-paths';
import { classifyImport, sharedFileOf, SHARED_FOLDER } from '../imports';
import { ResolvedProduct } from '../resolve-product';
import { perSource, sourceFileOf } from '../ts-source';

type ImportBinding = { specifier: string; name: string };
type Binding = ts.Node | ImportBinding;

const bindingsOf = perSource((source) => {
  const syntax = loadTypeScript();
  const locals = new Map<string, Binding>();
  const exported = new Map<string, Binding>();
  const barrels: string[] = [];
  const file = sourceFileOf(source);

  for (const statement of file.statements) {
    if (syntax.isImportDeclaration(statement) && syntax.isStringLiteral(statement.moduleSpecifier)) {
      const specifier = statement.moduleSpecifier.text;
      const clause = statement.importClause;

      if (!clause || clause.isTypeOnly) continue;
      if (clause.name) locals.set(clause.name.text, { specifier, name: 'default' });

      const bindings = clause.namedBindings;

      if (bindings && syntax.isNamespaceImport(bindings)) locals.set(bindings.name.text, { specifier, name: '*' });
      if (bindings && syntax.isNamedImports(bindings))
        for (const binding of bindings.elements)
          if (!binding.isTypeOnly)
            locals.set(binding.name.text, { specifier, name: (binding.propertyName ?? binding.name).text });

      continue;
    }

    const modifiers = syntax.canHaveModifiers(statement) ? syntax.getModifiers(statement) : undefined;
    const isExport = modifiers?.some(({ kind }) => kind === syntax.SyntaxKind.ExportKeyword);
    const isDefault = modifiers?.some(({ kind }) => kind === syntax.SyntaxKind.DefaultKeyword);
    const declare = (name: string, value: ts.Node) => {
      locals.set(name, value);
      if (isExport) exported.set(isDefault ? 'default' : name, value);
    };

    if (syntax.isVariableStatement(statement)) {
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (!initializer) continue;

        if (syntax.isIdentifier(name)) declare(name.text, initializer);
        else
          for (const element of name.elements)
            if (syntax.isBindingElement(element) && syntax.isIdentifier(element.name))
              declare(element.name.text, initializer);
      }
    } else if (syntax.isFunctionDeclaration(statement) && statement.body) {
      if (statement.name) declare(statement.name.text, statement.body);
      if (isDefault) exported.set('default', statement.body);
    } else if (syntax.isExportAssignment(statement) && !statement.isExportEquals) {
      exported.set('default', statement.expression);
    }
  }

  for (const statement of file.statements) {
    if (!syntax.isExportDeclaration(statement) || statement.isTypeOnly) continue;

    const specifier = statement.moduleSpecifier;
    const clause = statement.exportClause;
    const from = specifier && syntax.isStringLiteral(specifier) ? specifier.text : null;

    if (!clause && from) barrels.push(from);
    if (!clause || !syntax.isNamedExports(clause)) continue;

    for (const binding of clause.elements) {
      if (binding.isTypeOnly) continue;

      const name = (binding.propertyName ?? binding.name).text;
      const value = from ? { specifier: from, name } : locals.get(name);

      if (value) exported.set(binding.name.text, value);
    }
  }

  return { locals, exported, barrels };
});

const isWithin = (dir: string, file: string) => {
  const path = relative(dir, file);

  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
};

const sharedDirsOfPart = (product: ResolvedProduct, part: string) => {
  const dirs: string[] = [];

  for (let dir = dirname(part); isWithin(product.dir, dir); dir = dirname(dir)) {
    dirs.push(resolve(dir, SHARED_FOLDER));
    if (dir === product.dir) break;
  }

  if (dirs.length === 0) dirs.push(resolve(dirname(part), SHARED_FOLDER), resolve(product.dir, SHARED_FOLDER));
  if (product.base) dirs.push(resolve(product.base.dir, SHARED_FOLDER));

  return dirs;
};

type BoundNode = { file: string; node: ts.Node; shared: boolean };
type Resolution = BoundNode | { asset: string };
type BindingRequest = { file: string; binding: Binding; member?: string };
type NameRequest = { file: string; name: string };

export const sampleSourcesOf = (product: ResolvedProduct) => {
  const sources = new Map(product.parts.map((part) => [part.file, part.source]));

  return (part: string) => {
    const dirs = sharedDirsOfPart(product, part);
    const bindingsAt = (file: string) => {
      const source = sources.get(file) ?? readFileSync(file, 'utf8');

      sources.set(file, source);

      return bindingsOf(source);
    };

    const moduleOf = (specifier: string, from: string) => {
      const imported = classifyImport(specifier);

      if (imported.kind === 'shared') return sharedFileOf({ dirs, path: imported.path });
      if (imported.kind !== 'relative') return null;

      const path = resolve(dirname(from), specifier);

      return [dirname(part), ...dirs].some((dir) => isWithin(dir, path)) ? resolveSourceFile(path) : null;
    };

    const bindingOf = ({ file, binding, member }: BindingRequest, seen: Set<string>): Resolution[] => {
      if (!('specifier' in binding)) return [{ file, node: binding, shared: dirs.some((dir) => isWithin(dir, file)) }];

      const imported = classifyImport(binding.specifier);

      if (imported.kind === 'asset') return [{ asset: binding.specifier }];

      const resolved = moduleOf(binding.specifier, file);

      if (!resolved || !/\.[cm]?[jt]sx?$/u.test(resolved)) return [];

      return exportsOf({ file: resolved, name: binding.name === '*' ? (member ?? '*') : binding.name }, seen);
    };

    const exportsOf = ({ file, name }: NameRequest, seen: Set<string>): Resolution[] => {
      const key = `${file}\0${name}`;

      if (seen.has(key)) return [];
      seen.add(key);

      const { exported, barrels } = bindingsAt(file);
      const binding = exported.get(name);

      if (binding) return bindingOf({ file, binding }, seen);
      if (name === 'default') return [];

      return [
        ...(name === '*' ? [...exported.values()].flatMap((binding) => bindingOf({ file, binding }, seen)) : []),
        ...barrels.flatMap((specifier) => bindingOf({ file, binding: { specifier, name } }, seen)),
      ];
    };

    return ({ file, name, member }: NameRequest & { member?: string }): Resolution[] => {
      const binding = bindingsAt(file).locals.get(name);

      return binding ? bindingOf({ file, binding, member }, new Set()) : [];
    };
  };
};
