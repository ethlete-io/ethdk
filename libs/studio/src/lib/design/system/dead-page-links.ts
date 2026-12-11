import { existsSync, readdirSync, readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import ts from 'typescript';
import { isPagePart, pageOfPath, PageEntry, trimmedPagePath } from './page-paths';
import { Problem } from './problem';

export const DEAD_LINK_RULE = 'DEAD-LINK';

const PART_ENTRY = 'direction.component.ts';
const DESIGN_ALIAS = '@design/';
const STATIC_HREF = /(?<![[.\w-])href\s*=\s*"([^"]*)"/gu;
const BOUND_HREF = /\[(?:attr\.)?href\]\s*=/u;
const PROTOCOL = /^[a-z][a-z\d+.-]*:/iu;

type DrawnComponent = {
  file: string;
  template: string;
  imports: string[];
  hrefLiterals: string[];
};

type DrawingFile = {
  classes: Map<string, DrawnComponent>;
  defaultClass: string | null;
  importedFrom: Map<string, { specifier: string; name: string }>;
};

const propertyOf = (node: ts.ObjectLiteralExpression, key: string) =>
  node.properties.find(
    (property): property is ts.PropertyAssignment =>
      ts.isPropertyAssignment(property) && ts.isIdentifier(property.name) && property.name.text === key,
  )?.initializer;

const literalTextOf = (node: ts.Node | undefined) => {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node))
    return node.head.text + node.templateSpans.map((span) => '${}' + span.literal.text).join('');

  return null;
};

const hrefLiteralsIn = (node: ts.Node) => {
  const found: string[] = [];
  const visit = (child: ts.Node) => {
    if (
      ts.isPropertyAssignment(child) &&
      (ts.isIdentifier(child.name) || ts.isStringLiteral(child.name)) &&
      child.name.text === 'href'
    ) {
      const text = literalTextOf(child.initializer);
      if (text !== null) found.push(text);
    }
    ts.forEachChild(child, visit);
  };

  visit(node);

  return found;
};

const identifiersIn = (node: ts.Node) => {
  const names = new Set<string>();
  const visit = (child: ts.Node) => {
    if (ts.isIdentifier(child)) names.add(child.text);
    ts.forEachChild(child, visit);
  };

  visit(node);

  return names;
};

const componentMetadataOf = (node: ts.ClassDeclaration) => {
  const call = ts
    .getDecorators(node)
    ?.map((decorator) => decorator.expression)
    .find(
      (expression): expression is ts.CallExpression =>
        ts.isCallExpression(expression) &&
        ts.isIdentifier(expression.expression) &&
        expression.expression.text === 'Component',
    );
  const metadata = call?.arguments[0];

  return metadata && ts.isObjectLiteralExpression(metadata) ? metadata : null;
};

const readDrawingFile = (file: string): DrawingFile => {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const importedFrom = new Map<string, { specifier: string; name: string }>();
  const topLevel = new Map<string, ts.Node>();
  const classes = new Map<string, DrawnComponent>();
  let defaultClass: string | null = null;

  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const bindings = statement.importClause?.namedBindings;

      if (bindings && ts.isNamedImports(bindings))
        for (const element of bindings.elements)
          importedFrom.set(element.name.text, {
            specifier: statement.moduleSpecifier.text,
            name: (element.propertyName ?? element.name).text,
          });
    }
    if (ts.isVariableStatement(statement))
      for (const declaration of statement.declarationList.declarations)
        if (ts.isIdentifier(declaration.name) && declaration.initializer)
          topLevel.set(declaration.name.text, declaration.initializer);
  }

  for (const statement of source.statements) {
    if (!ts.isClassDeclaration(statement) || !statement.name) continue;
    const metadata = componentMetadataOf(statement);
    if (!metadata) continue;

    const template = literalTextOf(propertyOf(metadata, 'template')) ?? '';
    const importsNode = propertyOf(metadata, 'imports');
    const imports =
      importsNode && ts.isArrayLiteralExpression(importsNode)
        ? importsNode.elements.filter(ts.isIdentifier).map((identifier) => identifier.text)
        : [];
    const usedConsts = [...identifiersIn(statement)].flatMap((name) => {
      const initializer = topLevel.get(name);

      return initializer ? [initializer] : [];
    });
    const hrefLiterals = BOUND_HREF.test(template)
      ? [...hrefLiteralsIn(statement), ...usedConsts.flatMap(hrefLiteralsIn)]
      : [];

    classes.set(statement.name.text, { file, template, imports, hrefLiterals });
    if (statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword))
      defaultClass = statement.name.text;
  }

  return { classes, defaultClass, importedFrom };
};

const fileOfSpecifier = (options: { productDir: string; from: string; specifier: string }) => {
  const { productDir, from, specifier } = options;

  if (specifier.startsWith(DESIGN_ALIAS)) return resolve(productDir, specifier.slice(DESIGN_ALIAS.length), PART_ENTRY);
  if (specifier.startsWith('.')) {
    const base = resolve(dirname(from), specifier);

    return [base, `${base}.ts`, resolve(base, 'index.ts')].find((file) => existsSync(file) && file.endsWith('.ts'));
  }

  return undefined;
};

/** The internal link paths a page renders: its own template and every drawn component it embeds, its board left out. */
const pageLinkPathsOf = (options: { productDir: string; file: string; drawings: Map<string, DrawingFile> }) => {
  const { productDir, drawings } = options;
  const drawingOf = (file: string) => {
    const known = drawings.get(file);
    if (known) return known;

    const read = readDrawingFile(file);
    drawings.set(file, read);

    return read;
  };
  const seen = new Set<string>();
  const hrefs: string[] = [];
  const visit = (file: string, name: string) => {
    const key = `${file}#${name}`;
    if (seen.has(key) || !existsSync(file)) return;
    seen.add(key);

    const drawing = drawingOf(file);
    const component = drawing.classes.get(name);
    if (!component) return;

    hrefs.push(...[...component.template.matchAll(STATIC_HREF)].map((match) => match[1] ?? ''));
    hrefs.push(...component.hrefLiterals);

    for (const imported of component.imports) {
      if (drawing.classes.has(imported)) {
        visit(file, imported);
        continue;
      }

      const source = drawing.importedFrom.get(imported);
      const target = source && fileOfSpecifier({ productDir, from: file, specifier: source.specifier });
      if (source && target) visit(target, source.name);
    }
  };

  const page = drawingOf(options.file);
  if (page.defaultClass) visit(options.file, page.defaultClass);

  return new Set(hrefs.flatMap((href) => internalPathOf(href) ?? []));
};

/** The site path of an internal link; null for an anchor, an external link or a bound value. */
const internalPathOf = (href: string) => {
  const raw = href.trim();
  if (!raw || raw.startsWith('#') || raw.startsWith('//') || PROTOCOL.test(raw)) return null;
  if (raw.includes('{{') || raw.includes('${}')) return null;

  return trimmedPagePath(decodeURIComponent(raw.split(/[?#]/u)[0] ?? ''));
};

const mergedPartsOf = (productDir: string) => {
  const merged = resolve(productDir, 'merged.json');

  return existsSync(merged) ? Object.keys(JSON.parse(readFileSync(merged, 'utf8')) as Record<string, unknown>) : [];
};

type SketchJson = { target?: string | null; status?: string | null; change?: { part?: string | null } | null };

const sketchedPartsOf = (productDir: string) => {
  const sketches = resolve(productDir, 'sketches');
  if (!existsSync(sketches)) return [];

  return readdirSync(sketches, { withFileTypes: true }).flatMap((entry) => {
    const file = resolve(sketches, entry.name, 'sketch.json');
    if (!entry.isDirectory() || !existsSync(file)) return [];

    const sketch = JSON.parse(readFileSync(file, 'utf8')) as SketchJson;
    const part = sketch.target ?? sketch.change?.part;

    return part && sketch.status !== 'withdrawn' ? [part] : [];
  });
};

/**
 * One `DEAD-LINK` per internal link path that a merged page renders (its embedded header and footer included) and
 * no page opens, naming the pages that set it. A page in an open sketch counts as existing; anchors and external
 * links are left out.
 */
export const deadPageLinkProblemsOf = (productDir: string): Problem[] => {
  const merged = mergedPartsOf(productDir);
  const pageFiles = merged.flatMap((part) => {
    const file = resolve(productDir, part, PART_ENTRY);

    return isPagePart(part) && existsSync(file) ? [{ part, file }] : [];
  });
  const existing: PageEntry[] = [...new Set([...merged, ...sketchedPartsOf(productDir)])].map((part) => ({ part }));
  const drawings = new Map<string, DrawingFile>();
  const settersOf = new Map<string, { part: string; file: string }[]>();

  for (const page of pageFiles)
    for (const path of pageLinkPathsOf({ productDir, file: page.file, drawings }))
      if (!pageOfPath(path, existing)) settersOf.set(path, [...(settersOf.get(path) ?? []), page]);

  return [...settersOf].map(([path, pages]) => ({
    rule: DEAD_LINK_RULE,
    file: pages[0]?.file ?? productDir,
    at: path,
    message:
      `link ${path} opens no page; set on ${pages.map(({ part }) => part).join(', ')}. ` +
      'Draw the page it leads to (pages/<name> for /<name>), or point the link at an existing page.',
  }));
};
