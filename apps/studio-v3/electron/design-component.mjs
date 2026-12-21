import {
  createCssSelectorFromNode,
  CssSelector,
  parseTemplate,
  SelectorMatcher,
  tmplAstVisitAll,
  TmplAstRecursiveVisitor,
} from '@angular/compiler';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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
];
const TEMPLATE = 'page.component.html';
const STYLE = 'page.component.css';
const SOURCE = 'page.component.ts';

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

const classTailOf = (source) => {
  const declared = /export class \w+/u.exec(source ?? '');
  const after = declared ? source.slice(declared.index + declared[0].length) : '';

  return after.includes('{') ? after : ' {}\n';
};

/** The `page.component.ts` text for a template's imports, keeping the class body (from the `{` after the class name) of `source`. */
export function designSourceOf({ className, selector, imports, source = null }) {
  const tail = classTailOf(source);
  const body = tail.slice(tail.indexOf('{'));
  const core = CORE_NAMES.filter((name) => new RegExp(`\\b${name}\\b`, 'u').test(body));

  return [
    `import { ${['Component', ...core].join(', ')} } from '@angular/core';`,
    ...(imports.length ? [`import { ${imports.join(', ')} } from '@ethlete/components';`] : []),
    '',
    '@Component({',
    `  selector: '${selector}',`,
    `  templateUrl: './${TEMPLATE}',`,
    `  styleUrl: './${STYLE}',`,
    `  imports: [${imports.join(', ')}],`,
    '})',
    `export class ${className}${tail}`,
  ].join('\n');
}

/** Writes the Studio-owned head of `<dir>/page.component.ts` from its template; the agent's class body stays byte for byte. Writes only when the text changes. */
export function scaffoldDesignComponent(dir, names) {
  const template = readFileSync(join(dir, TEMPLATE), 'utf8');
  const read = templateImportsOf(template);
  if (read.error) return { ...read, written: false };
  const target = join(dir, SOURCE);
  const source = existsSync(target) ? readFileSync(target, 'utf8') : null;
  const next = designSourceOf({ ...designClassOf(names), imports: read.imports, source });
  const written = next !== source;
  if (written) writeFileSync(target, next);

  return { imports: read.imports, unknownElements: read.unknownElements, written };
}
