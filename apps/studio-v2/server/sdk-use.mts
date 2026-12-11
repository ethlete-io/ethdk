import {
  createCssSelectorFromNode,
  CssSelector,
  parseTemplate,
  SelectorMatcher,
  TmplAstBoundAttribute,
  TmplAstElement,
  type TmplAstNode,
  TmplAstRecursiveVisitor,
  TmplAstTemplate,
  TmplAstTextAttribute,
  tmplAstVisitAll,
} from '@angular/compiler';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { exportsThemes, mergedPartsOf } from './merged-parts.mts';

const SDK_MODULE = '@ethlete/components';
const DECLARATION = /ɵɵngDeclare(Component|Directive)\(/gu;
const ICON_CONSTANT = /^const (\w+) = \{\s*name: "([^"]+)"/gmu;
const CLASS_LIST = /^const (\w+) = \[([\w\s,]*)\];/gmu;
const PROVIDE_ICONS = /provideIcons\(([\w,\s]*)\)/gu;
const DEPENDENCY_TYPE = /\btype:\s*(?:i\d*\.)?(?:forwardRef\(\(\)\s*=>\s*)?(\w+)/gu;
const HOST_DIRECTIVE = /\bdirective:\s*(?:i\d*\.)?(\w+)/gu;
const QUOTED = /(['"])([\w-]+)\1/gu;

export type SdkDeclaration = {
  className: string;
  kind: 'component' | 'directive';
  selector: string;
  inner: string[];
  icons: string[];
};

/** The SDK bundle as Angular compiled it: icon constants by name, declarations by class, exported class lists. */
export type SdkBundle = {
  iconNames: ReadonlyMap<string, string>;
  declarations: ReadonlyMap<string, SdkDeclaration>;
  classLists: ReadonlyMap<string, string[]>;
};

/** One part's SDK use: the SDK classes its templates match, and the SDK icons it shows itself or through those. */
export type PartSdkUse = { classes: string[]; icons: string[] };

export type SdkComponentUse = {
  name: string;
  kind: SdkDeclaration['kind'];
  selector: string;
  users: string[];
  icons: string[];
};

const bracketBlockAt = (source: string, open: number) => {
  let depth = 0;
  let quote = '';

  for (let index = open; index < source.length; index++) {
    const char = source[index];

    if (quote) {
      if (char === '\\') index++;
      else if (char === quote) quote = '';
    } else if (char === '"' || char === "'" || char === '`') quote = char;
    else if (char === '[') depth++;
    else if (char === ']' && --depth === 0) return source.slice(open, index + 1);
  }

  return source.slice(open);
};

const listAfter = (block: string, key: string) => {
  const match = new RegExp(`\\b${key}:\\s*\\[`, 'u').exec(block);

  return match ? bracketBlockAt(block, match.index + match[0].length - 1) : '';
};

/** Reads the compiled `ɵɵngDeclare*` blocks of an `@ethlete/components` fesm bundle. */
export const sdkBundleOf = (bundle: string): SdkBundle => {
  const iconNames = new Map(
    [...bundle.matchAll(ICON_CONSTANT)].map(([, constant = '', name = '']) => [constant, name]),
  );
  const classLists = new Map(
    [...bundle.matchAll(CLASS_LIST)].map(([, name = '', list = '']) => [
      name,
      list
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean),
    ]),
  );
  const declarations = new Map<string, SdkDeclaration>();
  const starts = [...bundle.matchAll(DECLARATION)].map((match) => ({
    start: match.index ?? 0,
    kind: match[1] === 'Component' ? ('component' as const) : ('directive' as const),
  }));

  for (const [index, { start, kind }] of starts.entries()) {
    const end = bundle.indexOf('ɵɵngDeclareClassMetadata', start);
    const block = bundle.slice(
      start,
      Math.min(starts[index + 1]?.start ?? bundle.length, end < 0 ? bundle.length : end),
    );
    const className = /\btype:\s*(\w+)/u.exec(block)?.[1];
    const selector = /\bselector:\s*"((?:[^"\\]|\\.)*)"/u.exec(block)?.[1];

    if (!className || !selector) continue;

    const inner = [
      ...[...listAfter(block, 'dependencies').matchAll(DEPENDENCY_TYPE)].map(([, type = '']) => type),
      ...[...listAfter(block, 'hostDirectives').matchAll(HOST_DIRECTIVE)].map(([, type = '']) => type),
    ];
    const icons = [...block.matchAll(PROVIDE_ICONS)].flatMap(([, args = '']) =>
      args.split(',').flatMap((constant) => iconNames.get(constant.trim()) ?? []),
    );

    declarations.set(className, { className, kind, selector, inner: [...new Set(inner)], icons });
  }

  return { iconNames, declarations, classLists };
};

const bundleCache = new Map<string, { mtime: number; bundle: SdkBundle }>();

const bundleFileOf = (projectRoot: string) => {
  try {
    const manifest = createRequire(join(projectRoot, 'package.json')).resolve(`${SDK_MODULE}/package.json`);
    const file = join(dirname(manifest), 'fesm2022', 'ethlete-components.mjs');

    return existsSync(file) ? file : null;
  } catch {
    const file = join(projectRoot, 'node_modules', '@ethlete', 'components', 'fesm2022', 'ethlete-components.mjs');

    return existsSync(file) ? file : null;
  }
};

/** The project's installed `@ethlete/components` bundle, read once per file change; null when none is installed. */
export const installedSdkBundleOf = (projectRoot: string): SdkBundle | null => {
  const file = bundleFileOf(projectRoot);
  if (!file) return null;

  const mtime = statSync(file).mtimeMs;
  const cached = bundleCache.get(file);
  if (cached?.mtime === mtime) return cached.bundle;

  const bundle = sdkBundleOf(readFileSync(file, 'utf8'));
  bundleCache.set(file, { mtime, bundle });

  return bundle;
};

/** Every class `classNames` renders, itself included, through the compiled `dependencies` and host directives. */
export const innerClassesOf = (classNames: Iterable<string>, bundle: SdkBundle) => {
  const seen = new Set<string>();
  const queue = [...classNames];

  for (let className = queue.pop(); className !== undefined; className = queue.pop()) {
    if (seen.has(className)) continue;
    seen.add(className);
    queue.push(...(bundle.declarations.get(className)?.inner ?? []));
  }

  return seen;
};

type ComponentSource = { imports: string[]; templates: string[] };

const stringOf = (node: ts.Expression) => {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node))
    return node.head.text + node.templateSpans.map((span) => span.literal.text).join('');

  return undefined;
};

const componentsOf = (source: ts.SourceFile, readSibling: (path: string) => string | undefined) => {
  const found: ComponentSource[] = [];

  const visit = (node: ts.Node) => {
    if (ts.isClassDeclaration(node))
      for (const decorator of ts.getDecorators(node) ?? []) {
        const call = decorator.expression;
        if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression) || call.expression.text !== 'Component')
          continue;

        const options = call.arguments[0];
        if (!options || !ts.isObjectLiteralExpression(options)) continue;

        const component: ComponentSource = { imports: [], templates: [] };

        for (const property of options.properties) {
          if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.name)) continue;

          const key = property.name.text;
          const value = property.initializer;

          if (key === 'imports' && ts.isArrayLiteralExpression(value))
            for (const element of value.elements) {
              const target = ts.isSpreadElement(element) ? element.expression : element;
              if (ts.isIdentifier(target)) component.imports.push(target.text);
            }

          const text = stringOf(value);

          if (key === 'template' && text !== undefined) component.templates.push(text);
          if (key === 'templateUrl' && text !== undefined) {
            const html = readSibling(text);
            if (html !== undefined) component.templates.push(html);
          }
        }

        found.push(component);
      }

    ts.forEachChild(node, visit);
  };

  visit(source);

  return found;
};

const sdkImportsOf = (source: ts.SourceFile) => {
  const local = new Map<string, string>();

  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== SDK_MODULE
    )
      continue;

    const bindings = statement.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings))
      for (const element of bindings.elements)
        local.set(element.name.text, (element.propertyName ?? element.name).text);
  }

  return local;
};

const referencedIdentifiersOf = (source: ts.SourceFile) => {
  const found = new Set<string>();

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isIdentifier(node)) found.add(node.text);
    ts.forEachChild(node, visit);
  };

  visit(source);

  return found;
};

const stringLiteralsOf = (source: ts.SourceFile) => {
  const found = new Set<string>();

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) found.add(node.text);
    ts.forEachChild(node, visit);
  };

  visit(source);

  return found;
};

class TemplateUse extends TmplAstRecursiveVisitor {
  readonly classes = new Set<string>();
  readonly values = new Set<string>();
  readonly matcher: SelectorMatcher<string>;

  constructor(matcher: SelectorMatcher<string>) {
    super();
    this.matcher = matcher;
  }

  override visitElement(element: TmplAstElement) {
    this.matchNode(element);
    super.visitElement(element);
  }

  override visitTemplate(template: TmplAstTemplate) {
    this.matchNode(template);
    super.visitTemplate(template);
  }

  override visitTextAttribute(attribute: TmplAstTextAttribute) {
    this.values.add(attribute.value);
  }

  override visitBoundAttribute(attribute: TmplAstBoundAttribute) {
    const source = ((attribute.value as { source?: string | null }).source ?? '').trim();
    for (const [, , literal = ''] of source.matchAll(QUOTED)) this.values.add(literal);
  }

  private matchNode(node: TmplAstElement | TmplAstTemplate) {
    this.matcher.match(createCssSelectorFromNode(node), (_, className) => this.classes.add(className));
  }
}

const templateUseOf = (template: string, matcher: SelectorMatcher<string>) => {
  const use = new TemplateUse(matcher);
  const { nodes, errors } = parseTemplate(template, 'direction.component.ts');
  if (!errors?.length) tmplAstVisitAll(use, nodes as TmplAstNode[]);

  return use;
};

/** The SDK classes of `candidates` whose selector matches an element of `markup`. */
export const sdkClassesInMarkupOf = (markup: string, candidates: Iterable<string>, bundle: SdkBundle) => {
  const matcher = new SelectorMatcher<string>();
  for (const className of candidates) {
    const selector = bundle.declarations.get(className)?.selector;
    if (selector) matcher.addSelectables(CssSelector.parse(selector), className);
  }

  return [...templateUseOf(markup, matcher).classes];
};

/**
 * What the part's TypeScript sources use of the SDK, by construction: an SDK class counts only when a component imports
 * it from `@ethlete/components` and its selector matches an element of that component's template; an icon counts by a
 * template attribute, a string literal or a referenced constant, or through a used class and every class it renders.
 */
export const partSdkUseOf = (
  dir: string,
  selectors: ReadonlyMap<string, string>,
  bundle: SdkBundle | null,
  iconNames: ReadonlyMap<string, string> = bundle?.iconNames ?? new Map(),
): PartSdkUse => {
  const known = new Set(iconNames.values());
  const classes = new Set<string>();
  const icons = new Set<string>();
  const files = existsSync(dir)
    ? readdirSync(dir).filter(
        (file) => file.endsWith('.ts') && !file.endsWith('.spec.ts') && !file.endsWith('.stories.ts'),
      )
    : [];

  for (const file of files) {
    const code = readFileSync(join(dir, file), 'utf8');
    const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
    const sdkImports = sdkImportsOf(source);
    const readSibling = (path: string) => {
      const html = join(dir, path);
      return existsSync(html) ? readFileSync(html, 'utf8') : undefined;
    };

    for (const { imports, templates } of componentsOf(source, readSibling)) {
      const matcher = new SelectorMatcher<string>();
      const imported = imports.flatMap((name) => {
        const sdkName = sdkImports.get(name);
        if (!sdkName) return [];
        return bundle?.classLists.get(sdkName) ?? [sdkName];
      });

      for (const className of new Set(imported)) {
        const selector = selectors.get(className);
        if (selector) matcher.addSelectables(CssSelector.parse(selector), className);
      }

      for (const template of templates) {
        const use = templateUseOf(template, matcher);
        for (const className of use.classes) classes.add(className);
        for (const value of use.values) if (known.has(value)) icons.add(value);
      }
    }

    for (const literal of stringLiteralsOf(source)) if (known.has(literal)) icons.add(literal);

    for (const identifier of referencedIdentifiersOf(source)) {
      const name = sdkImports.has(identifier) ? iconNames.get(sdkImports.get(identifier) ?? '') : undefined;
      if (name) icons.add(name);
    }
  }

  if (bundle)
    for (const className of innerClassesOf(classes, bundle))
      for (const icon of bundle.declarations.get(className)?.icons ?? []) icons.add(icon);

  return { classes: [...classes], icons: [...icons].sort() };
};

/** Whether the part's entry exports themes: a theme foundation's example markup is no use of the SDK. */
export const isThemePart = (dir: string) => {
  const entry = join(dir, 'direction.component.ts');

  return existsSync(entry) && exportsThemes(readFileSync(entry, 'utf8'));
};

const selectorsOf = (bundle: SdkBundle) =>
  new Map([...bundle.declarations.values()].map(({ className, selector }) => [className, selector]));

const KEBAB_BOUNDARY = /([a-z0-9])([A-Z])/gu;

/** The `et-` name a selector answers to, without `et-`: `button` for `[et-button]`, `tooltip` for `[etTooltip]`. */
export const sdkNameOf = (selector: string) =>
  [...selector.matchAll(/[A-Za-z][\w-]*/gu)]
    .map(([token]) => token.replace(KEBAB_BOUNDARY, '$1-$2').toLowerCase())
    .find((name) => name.startsWith('et-'))
    ?.slice('et-'.length) ?? null;

/**
 * The SDK use of each merged non-theme part of the product, `skip` left out, by part; empty without an installed SDK
 * bundle and without `iconNames` to fall back on.
 */
export const partSdkUsesOf = (
  designRoot: string,
  product: string,
  options: { skip?: string; iconNames?: ReadonlyMap<string, string> } = {},
) => {
  const bundle = installedSdkBundleOf(join(designRoot, '..', '..'));
  const selectors = bundle ? selectorsOf(bundle) : new Map<string, string>();
  const iconNames = bundle?.iconNames ?? options.iconNames ?? new Map();
  const uses = new Map<string, PartSdkUse>();

  for (const { part, file } of mergedPartsOf(designRoot, product))
    if (part !== options.skip) uses.set(part, partSdkUseOf(dirname(file), selectors, bundle, iconNames));

  return { bundle, uses };
};

/** The SDK classes the product's merged non-theme parts use, each with its users and the icons it brings along. */
export const sdkUseOf = (designRoot: string, product: string): Map<string, SdkComponentUse> => {
  const { bundle, uses } = partSdkUsesOf(designRoot, product);
  const used = new Map<string, SdkComponentUse>();
  if (!bundle) return used;

  for (const [part, { classes }] of uses)
    for (const className of classes) {
      const declaration = bundle.declarations.get(className);
      if (!declaration) continue;

      const entry = used.get(className) ?? {
        name: sdkNameOf(declaration.selector) ?? className,
        kind: declaration.kind,
        selector: declaration.selector,
        users: [],
        icons: [
          ...new Set(
            [...innerClassesOf([className], bundle)].flatMap((inner) => bundle.declarations.get(inner)?.icons ?? []),
          ),
        ].sort(),
      };
      entry.users.push(part);
      used.set(className, entry);
    }

  return used;
};
