import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import ts from 'typescript';
import { PlacedColorPair } from './theme-contrast';

type Compiler = typeof import('@angular/compiler', { with: { 'resolution-mode': 'import' } });
type TemplateNode = { attributes?: unknown; inputs?: unknown };
type Attribute = { name: string; value: string };
type Bound = { name: string; value: { source?: string | null } };

const PART_ENTRY = 'direction.component.ts';
const PART_IMPORT = /^@design\/([\w.-]+)\/([\w.-]+)$/u;
const THEMES_EXPORT = /\bexport\s+const\s+(?:themes|surfaceThemes|colorThemes)\b/u;
const EXPORTED_CLASS = /\bexport\s+(default\s+)?class\s+(\w+)/gu;
const SELECTOR = /\bselector\s*:\s*['"`]([^'"`]+)['"`]/u;
const OVERLAY_PANE = /^et\w+Surface$/u;
const NESTED_KEYS = ['children', 'branches', 'cases', 'empty', 'placeholder', 'loading', 'error'] as const;

type Placement = { surface: string | undefined; raise: number; color: string | undefined };

/** A colour and the surface it sits on at one place; `null` is the default colour or the base surface. */
type Place = { color: string | null; surface: string | null; raise: number };

const placesOf = (...places: Place[]) =>
  new Map(places.map((place) => [`${place.color ?? ''}|${place.surface ?? ''}|${place.raise}`, place]));

const BASE = placesOf({ color: null, surface: null, raise: 0 });

const nestedOf = (node: object): object[] =>
  NESTED_KEYS.flatMap((key) => {
    const value: unknown = (node as Record<string, unknown>)[key];
    const entries = Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : [];

    return entries.flatMap((entry: object) => ('visit' in entry ? [entry] : nestedOf(entry)));
  });

const templatesOf = (source: string) => {
  const file = ts.createSourceFile(PART_ENTRY, source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isPropertyAssignment(node) &&
      node.name.getText(file) === 'template' &&
      (ts.isStringLiteral(node.initializer) || ts.isNoSubstitutionTemplateLiteral(node.initializer))
    )
      found.push(node.initializer.text);
    ts.forEachChild(node, visit);
  };
  visit(file);

  return found;
};

const importedPartsOf = (source: string, part: string) => {
  const file = ts.createSourceFile(PART_ENTRY, source, ts.ScriptTarget.Latest);

  return file.statements.flatMap((statement) => {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) return [];

    const clause = statement.importClause;
    const bindings = clause?.namedBindings;
    const isValue =
      !clause ||
      (!clause.isTypeOnly &&
        (!!clause.name ||
          !bindings ||
          ts.isNamespaceImport(bindings) ||
          !bindings.elements.length ||
          bindings.elements.some((element) => !element.isTypeOnly)));
    const match = PART_IMPORT.exec(statement.moduleSpecifier.text);
    const imported = match ? `${match[1]}/${match[2]}` : part;

    return isValue && imported !== part ? [imported] : [];
  });
};

const selectorsOf = (source: string) => {
  let start = 0;

  return [...source.matchAll(EXPORTED_CLASS)].flatMap((match) => {
    const selector = SELECTOR.exec(source.slice(start, match.index))?.[1];
    start = match.index + match[0].length;

    return !match[1] && selector ? [selector] : [];
  });
};

const providedOf = (node: TemplateNode, name: string) => {
  const attribute = (node.attributes as Attribute[]).find((entry) => entry.name === name);
  if (attribute) return attribute.value.trim() || undefined;

  const bound = (node.inputs as Bound[]).find((entry) => entry.name === name);
  if (!bound) return undefined;

  return /^(['"])([\w-]+)\1$/u.exec((bound.value.source ?? '').trim())?.[2] ?? 'all';
};

/**
 * The colour themes the merged parts of the Studio v2 product in `productDir` are placed in by their users, each with
 * the surface it sits on at that place; the default colour and a theme bound from a value that cannot be read are
 * left out. `compiler` is `@angular/compiler`.
 */
export const placedColorPairsWith = (compiler: Compiler, productDir: string): PlacedColorPair[] => {
  const merged = resolve(productDir, 'merged.json');
  if (!existsSync(merged)) return [];

  const sources = new Map(
    Object.keys(JSON.parse(readFileSync(merged, 'utf8')) as Record<string, unknown>).flatMap((part) => {
      const file = resolve(productDir, part, PART_ENTRY);
      const source = existsSync(file) ? readFileSync(file, 'utf8') : '';

      return source ? [[part, source] as const] : [];
    }),
  );
  const parts = [...sources].filter(([, source]) => !THEMES_EXPORT.test(source)).map(([part]) => part);
  const users = new Map<string, string[]>(parts.map((part) => [part, []]));
  for (const [part, source] of sources)
    for (const imported of importedPartsOf(source, part)) users.get(imported)?.push(part);

  const isHost = (node: object): node is TemplateNode =>
    node instanceof compiler.TmplAstElement || node instanceof compiler.TmplAstTemplate;
  const raiseOf = (node: TemplateNode) => {
    const attributes = node.attributes as Attribute[];
    const has = (name: string) => attributes.some((entry) => entry.name === name);
    const fill = attributes.find((entry) => entry.name === 'fill')?.value;
    const isFormField =
      node instanceof compiler.TmplAstElement && (node.name === 'et-form-field' || has('etFormField'));

    if (has('etAutoSurface')) return 1;
    if (node instanceof compiler.TmplAstTemplate && attributes.some(({ name }) => OVERLAY_PANE.test(name))) return 1;
    if (isFormField && fill === 'filled') return 1;

    return isFormField && fill === 'sunken' ? -1 : 0;
  };
  const matches = (node: object, selector: string) =>
    node instanceof compiler.TmplAstElement &&
    (selector.startsWith('[') ? node.attributes.some(({ name }) => `[${name}]` === selector) : node.name === selector);
  const placementsIn = (source: string, selectors: string[]) => {
    const found: Placement[] = [];
    const visit = (nodes: object[], around: Placement) => {
      for (const node of nodes) {
        const surface = isHost(node) ? providedOf(node, 'etProvideSurface') : undefined;
        const own = isHost(node)
          ? {
              surface: surface ?? around.surface,
              raise: surface === undefined ? around.raise + raiseOf(node) : 0,
              color: providedOf(node, 'etProvideColor') ?? around.color,
            }
          : around;

        if (selectors.some((selector) => matches(node, selector))) found.push(own);
        visit(nestedOf(node), own);
      }
    };

    for (const template of templatesOf(source)) {
      const { nodes, errors } = compiler.parseTemplate(template, PART_ENTRY);
      if (!errors?.length) visit(nodes, { surface: undefined, raise: 0, color: undefined });
    }

    return found;
  };

  const placed = new Map<string, Map<string, Place>>();
  const placedOf = (part: string, seen: ReadonlySet<string>): Map<string, Place> => {
    const known = placed.get(part);
    if (known) return known;

    const own = (users.get(part) ?? []).filter((user) => !seen.has(user));
    if (!own.length) return BASE;

    const result = new Map<string, Place>();
    for (const user of own) {
      const copies = placementsIn(sources.get(user) ?? '', selectorsOf(sources.get(part) ?? ''));

      for (const copy of copies.length ? copies : [{ surface: undefined, raise: 0, color: undefined }]) {
        if (copy.surface === 'all' || copy.color === 'all') continue;

        const around = placedOf(user, new Set([...seen, part])).values();
        const places = [...around].map((place) => ({
          color: copy.color ?? place.color,
          surface: copy.surface ?? place.surface,
          raise: copy.surface === undefined ? place.raise + copy.raise : copy.raise,
        }));
        for (const [key, place] of placesOf(...places)) result.set(key, place);
      }
    }
    if (!seen.size) placed.set(part, result);

    return result;
  };

  const pairs = parts.flatMap((part) => [...placedOf(part, new Set()).values()]);

  return [...placesOf(...pairs).values()].flatMap(({ color, surface, raise }) =>
    color === null ? [] : [{ color, surface, raise }],
  );
};

/** {@link placedColorPairsWith} with `@angular/compiler` loaded; empty without it. */
export const placedColorPairsOf = async (productDir: string): Promise<PlacedColorPair[]> => {
  const compiler: Compiler | null = await import('@angular/compiler').catch(() => null);

  return compiler ? placedColorPairsWith(compiler, productDir) : [];
};
