import {
  createCssSelectorFromNode,
  CssSelector,
  parseTemplate,
  SelectorMatcher,
  tmplAstVisitAll,
  TmplAstRecursiveVisitor,
} from '@angular/compiler';
import { lstatSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SDK_LIB = fileURLToPath(new URL('../../../libs/components/src/lib', import.meta.url));
const CORE_NAMES = [
  'signal',
  'computed',
  'input',
  'output',
  'model',
  'effect',
  'inject',
  'linkedSignal',
  'viewChild',
  'viewChildren',
  'contentChild',
  'contentChildren',
  'afterNextRender',
  'afterRenderEffect',
  'untracked',
  'ElementRef',
  'DestroyRef',
  'DOCUMENT',
];
const TEMPLATE = 'page.component.html';
const STYLE = 'page.component.css';
const SOURCE = 'page.component.ts';
const FOLDER_FILES = { template: TEMPLATE, style: STYLE, source: SOURCE, free: false };

/** The files of a free round variant `<id>.html` + `<id>.css` scaffolded as `<id>.component.ts`, whose host stands for the page body. */
export const freeDesignFilesOf = (id) => ({
  template: `${id}.html`,
  style: `${id}.css`,
  source: `${id}.component.ts`,
  free: true,
});

let registry = null;

const sourceFilesOf = (at) =>
  readdirSync(at).flatMap((name) => {
    const path = join(at, name);
    if (statSync(path).isDirectory()) return sourceFilesOf(path);

    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });

const sdkMatcher = () => {
  if (registry) return registry;
  const files = sourceFilesOf(SDK_LIB);
  const selectorOf = new Map();
  for (const file of files) {
    for (const match of readFileSync(file, 'utf8').matchAll(/selector:\s*'([^']+)'[\s\S]*?export class (\w+)/gu)) {
      selectorOf.set(match[2], match[1]);
    }
  }
  registry = new SelectorMatcher();
  for (const file of files.filter((path) => path.endsWith('.imports.ts'))) {
    for (const match of readFileSync(file, 'utf8').matchAll(/export const (\w+_IMPORTS) = \[([^\]]*)\]/gu)) {
      for (const member of match[2].split(',').map((name) => name.trim())) {
        const css = selectorOf.get(member);
        if (css) registry.addSelectables(CssSelector.parse(css), match[1]);
      }
    }
  }

  return registry;
};

const wordsOf = (parts) =>
  parts
    .join('-')
    .toLowerCase()
    .split(/[^a-z0-9]+/u)
    .filter(Boolean);

/** The class name and element selector of one design variant, unique per product, page, round and variant id. */
export function designClassOf(parts) {
  const words = wordsOf(parts);

  return {
    className: `Design${words.map((word) => word[0].toUpperCase() + word.slice(1)).join('')}`,
    selector: `studio-design-${words.join('-')}`,
  };
}

/** The SDK `*_IMPORTS` groups a template uses and the custom elements no SDK selector matches; `error` on a template that does not parse. */
export function templateImportsOf(html, file = TEMPLATE) {
  const { nodes, errors } = parseTemplate(html, file, { preserveWhitespaces: false });
  if (errors?.length) return { error: errors.map(String).join('\n'), imports: [], unknownElements: [] };
  const matcher = sdkMatcher();
  const groups = new Set();
  const unknown = new Set();
  const visit = (node, name) => {
    let hit = false;
    matcher.match(createCssSelectorFromNode(node), (_, group) => {
      groups.add(group);
      hit = true;
    });
    if (!hit && name.includes('-') && name !== 'ng-template' && name !== 'ng-container' && name !== 'ng-content') {
      unknown.add(name);
    }
  };
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      visitElement(element) {
        visit(element, element.name);
        super.visitElement(element);
      }
      visitTemplate(template) {
        if (template.tagName) visit(template, template.tagName);
        super.visitTemplate(template);
      }
    })(),
    nodes,
  );

  return { imports: [...groups].sort(), unknownElements: [...unknown].sort() };
}

const CLASS_DECLARATION =
  /^[ \t]*(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class(?:\s+(?!extends\b|implements\b)([\w$]+))?/gmu;
const COMPONENT_DECORATOR = /@Component\s*\(/u;

const componentClassOf = (source, declarations, className) => {
  const named = declarations.find((match) => match[1] === className);
  if (named) return named;
  const decorated = declarations.find((match, index) => {
    const from = index === 0 ? 0 : declarations[index - 1].index;

    return COMPONENT_DECORATOR.test(source.slice(from, match.index));
  });

  return decorated ?? declarations[0];
};

const classTailOf = (source, className) => {
  if (source === null || source.trim() === '') return ' {}\n';
  const declarations = [...source.matchAll(CLASS_DECLARATION)];
  const declared = componentClassOf(source, declarations, className);
  if (!declared) return null;
  const after = source.slice(declared.index + declared[0].length);

  return after.includes('{') ? after : null;
};

/** The component source text for a template's imports, keeping the class body (from the `{` after the class name) of `source`; `null` when `source` holds no class declaration to keep. */
export function designSourceOf({ className, selector, imports, source = null, files = FOLDER_FILES }) {
  const tail = classTailOf(source, className);
  if (tail === null) return null;
  const body = tail.slice(tail.indexOf('{'));
  const core = CORE_NAMES.filter((name) => new RegExp(`\\b${name}\\b`, 'u').test(body));

  return [
    `import { ${['Component', ...core].join(', ')} } from '@angular/core';`,
    ...(imports.length ? [`import { ${imports.join(', ')} } from '@ethlete/components';`] : []),
    '',
    '@Component({',
    `  selector: '${selector}',`,
    `  templateUrl: './${files.template}',`,
    `  styleUrl: './${files.style}',`,
    ...(files.free ? [`  host: { 'data-free-body': '' },`] : []),
    `  imports: [${imports.join(', ')}],`,
    '})',
    `export class ${className}${tail.startsWith(' ') ? tail : ` ${tail}`}`,
  ].join('\n');
}

const insideOf = (root, path) => path === root || path.startsWith(root + sep);

/** Writes `next` to `file` only while it still holds `expected` (`null`: the file must not exist); `false` when it changed meanwhile. */
export function writeIfUnchanged(file, expected, next) {
  const current = lstatSync(file, { throwIfNoEntry: false }) ? readFileSync(file, 'utf8') : null;
  if (current !== expected) return false;
  writeFileSync(file, next);

  return true;
}

const WRITE_ATTEMPTS = 5;

/** Writes the Studio-owned head of `<dir>/page.component.ts` (or of `files.source`, see `freeDesignFilesOf`) from its template; the agent's class body stays byte for byte. Writes only when the text changes, never through a symlink and (with `root`) never outside `root`, and never over a file that changed since it was read (it retries on the newer content); a variant it cannot read or keep comes back as `error`. */
export function scaffoldDesignComponent(dir, names, { root = null, beforeWrite = null, files = FOLDER_FILES } = {}) {
  const { template: TEMPLATE, style: STYLE, source: SOURCE } = files;
  try {
    if (lstatSync(dir).isSymbolicLink()) return { error: 'Der Ordner ist ein Symlink', written: false };
    if (root && !insideOf(realpathSync(root), realpathSync(dir))) {
      return { error: 'Der Ordner liegt außerhalb des Design-Ordners', written: false };
    }
    const templatePath = join(dir, TEMPLATE);
    if (lstatSync(templatePath).isSymbolicLink()) return { error: `${TEMPLATE} ist ein Symlink`, written: false };
    if (lstatSync(join(dir, STYLE), { throwIfNoEntry: false })?.isSymbolicLink()) {
      return { error: `${STYLE} ist ein Symlink`, written: false };
    }
    const read = templateImportsOf(readFileSync(templatePath, 'utf8'), TEMPLATE);
    if (read.error) return { ...read, written: false };
    const target = join(dir, SOURCE);
    for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
      const existing = lstatSync(target, { throwIfNoEntry: false });
      if (existing?.isSymbolicLink()) return { error: `${SOURCE} ist ein Symlink`, written: false };
      const source = existing ? readFileSync(target, 'utf8') : null;
      const next = designSourceOf({ ...designClassOf(names), imports: read.imports, source, files });
      if (next === null)
        return { error: `${SOURCE} enthält keine Klasse, ihr Inhalt bleibt unverändert`, written: false };
      if (next === source) return { imports: read.imports, unknownElements: read.unknownElements, written: false };
      beforeWrite?.();
      if (writeIfUnchanged(target, source, next)) {
        return { imports: read.imports, unknownElements: read.unknownElements, written: true };
      }
    }

    return { error: `${SOURCE} ändert sich laufend, Studio schreibt sie nicht`, written: false };
  } catch (error) {
    return { error: error.code === 'ENOENT' ? `${TEMPLATE} fehlt` : error.message, written: false };
  }
}
