import {
  createCssSelectorFromNode,
  parseTemplate,
  R3TargetBinder,
  SelectorMatcher,
  tmplAstVisitAll,
  TmplAstRecursiveVisitor,
} from '@angular/compiler';
import { lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { onceByContent } from './by-content.mjs';
import { CLASS_DECLARATION, componentClassOf } from './component-class.mjs';
import { DESIGN_MODULE } from '../src/canvas/design-provided.ts';
import { dataMemberOf } from '../src/app/free-section.ts';
import { hostClassEntryOf, hostClassesOf } from './host-class.mjs';
import { dataReadsOf, dataSetIdsIn, ownSetsFileOf, withDataMembersOf, withoutDataMembers } from './data-loops.mjs';
import { SDK_PACKAGES, sdkImportsOf, sdkImportStatementsOf, sdkMatcher } from './sdk-hosts.mjs';
import { STUDIO_ELEMENT_HELPERS, STUDIO_HELPER_NAMES, studioHelpersIn } from './studio-helpers.mjs';
import { rewriting } from './turn-writes.mjs';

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
/** The files of a free round variant `<id>.html` + `<id>.css` scaffolded as `<id>.component.ts`, whose host stands for the page body. */
export const freeDesignFilesOf = (id) => ({
  template: `${id}.html`,
  style: `${id}.css`,
  source: `${id}.component.ts`,
  free: true,
});

/** The names a free page folder's `page.html` is scaffolded under, so its class and selector stay put across reads and the adopt. */
export const freePageNamesOf = (product, pageId) => [product, pageId, 'page'];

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

const importsReadIn = onceByContent((html, file) => {
  const { nodes, errors } = parseTemplate(html, file, { preserveWhitespaces: false });
  if (errors?.length) return { error: errors.map(String).join('\n'), imports: [], unknownElements: [] };
  const matcher = sdkMatcher();
  const sdkNames = new Set();
  const unknown = new Set();
  const elements = new Set();
  const attributes = new Set();
  const visit = (node, name) => {
    for (const { name: attribute } of node.attributes) attributes.add(attribute);
    if (Object.hasOwn(STUDIO_ELEMENT_HELPERS, name)) {
      elements.add(STUDIO_ELEMENT_HELPERS[name]);

      return;
    }
    if (name === 'studio-media') {
      elements.add('StudioMediaComponent');

      return;
    }
    let hit = false;
    matcher.match(createCssSelectorFromNode(node), (_, sdkClass) => {
      sdkNames.add(sdkClass.name);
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

  const pipes = /\|\s*assetUrl\b/u.test(html)
    ? new R3TargetBinder(new SelectorMatcher()).bind({ template: nodes }).getUsedPipes()
    : [];
  const studioImports = [
    ...studioHelpersIn(html),
    ...(pipes.includes('assetUrl') ? ['AssetUrlPipe'] : []),
    ...[...elements].sort(),
  ];

  return {
    imports: sdkImportsOf(sdkNames),
    unknownElements: [...unknown].sort(),
    studioImports,
    attributes: [...attributes],
  };
});

/** The SDK `*_IMPORTS` groups a template uses and the custom elements no SDK selector matches; `error` on a template that does not parse. `studioImports` names the `studio:design` helpers it uses; `used` holds the `bausteine` (see `bausteineIn`) the template places. */
export function templateImportsOf(html, file = 'page.html', { bausteine = [] } = {}) {
  const { attributes, ...read } = importsReadIn(html, file);
  if (read.error || !bausteine.length) return read;
  const byAttribute = new Map(bausteine.map((baustein) => [baustein.attribute, baustein]));

  return { ...read, used: attributes.flatMap((attribute) => byAttribute.get(attribute) ?? []) };
}

const IMPORT_STATEMENT = /^import\s+(?:type\s+)?(?:[^'";]*?\s+from\s+)?(['"])([^'"\n]+)\1[ \t]*;?[ \t]*$/gmu;
const GENERATED_SOURCES = new Set(['@angular/core', ...SDK_PACKAGES]);
const ROWS_HELPER = 'injectStudioRows';
const ROW_TYPE = 'StudioRow';
const CORE_TYPES = ['Signal', 'WritableSignal'];
const STUDIO_HELPERS = new Set([
  ...STUDIO_HELPER_NAMES,
  'AssetUrlPipe',
  'StudioMediaComponent',
  ROWS_HELPER,
  `type ${ROW_TYPE}`,
]);

/** @param {string} name */
const localNameOf = (name) => name.split(/\s+/u).at(-1);

const BAUSTEIN_IMPORT =
  /^import\s+\{\s*Design\w+\s*\}\s+from\s+['"]\.\.?\/(?:(?:[^'"]*\/)?([a-z0-9-]+)\/\1|(?:\.\.\/)*[a-z0-9-]+)\.component['"]/u;

const studioNamesOf = (statement) =>
  (/^import\s+\{([^}]*)\}\s+from\s+['"]studio:design['"]/u.exec(statement)?.[1] ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);

const isGeneratedStudioImport = (statement) => {
  const list = studioNamesOf(statement);

  return list.length > 0 && list.every((name) => STUDIO_HELPERS.has(name));
};

/** The names `source` imports by hand from `from` above its class and `tail`, the class from its name on, reads; each as written (`type A`, `A as B`). */
const usedNamesOf = (source, className, from, tail) => {
  if (source === null) return [];
  const declared = componentClassOf(source, [...source.matchAll(CLASS_DECLARATION)], className);

  return [...source.slice(0, declared?.index).matchAll(IMPORT_STATEMENT)]
    .filter((match) => match[2] === from)
    .flatMap(([statement]) => {
      const [, type, list] = /^import\s+(type\s+)?\{([^}]*)\}/u.exec(statement.trim()) ?? [];

      return (list ?? '')
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean)
        .map((name) => (type ? `type ${name}` : name));
    })
    .filter((name) => tail.split(/[^\w$]+/u).includes(localNameOf(name)));
};

/** `names` and each of `written` whose local name is not among them. */
const withNamesOf = (names, written) => {
  const known = new Set(names.map(localNameOf));

  return [...names, ...written.filter((name) => !known.has(localNameOf(name)))];
};

/** The import statements of `source` above its class that the scaffold does not write itself, in order. */
const keptImportsOf = (source, className) => {
  if (source === null) return [];
  const declared = componentClassOf(source, [...source.matchAll(CLASS_DECLARATION)], className);
  const head = declared ? source.slice(0, declared.index) : source;

  return [...head.matchAll(IMPORT_STATEMENT)]
    .filter((match) => !GENERATED_SOURCES.has(match[2]))
    .map((match) => match[0].trim())
    .filter((statement) => !isGeneratedStudioImport(statement) && !BAUSTEIN_IMPORT.test(statement));
};

/** What `source` declares between its imports and its class (a dialog's component, a constant), without the class's own decorator. */
const codeAboveOf = (source, className) => {
  if (source === null) return '';
  const declarations = [...source.matchAll(CLASS_DECLARATION)];
  const declared = componentClassOf(source, declarations, className);
  if (!declared) return '';
  const before = declarations[declarations.indexOf(declared) - 1]?.index ?? 0;
  const own = [...source.slice(before, declared.index).matchAll(/^@Component\s*\(/gmu)].at(-1);

  return source
    .slice(0, own ? before + own.index : declared.index)
    .replace(IMPORT_STATEMENT, '')
    .trim();
};

const classTailOf = (source, className) => {
  if (source === null || source.trim() === '') return ' {}\n';
  const declarations = [...source.matchAll(CLASS_DECLARATION)];
  const declared = componentClassOf(source, declarations, className);
  if (!declared) return null;
  const after = source.slice(declared.index + declared[0].length);

  return after.includes('{') ? after : null;
};

/** The code of the class file `source` without the imports and the decorator that Studio writes for its class; `null` without a class. */
export const ownCodeOf = (source) => {
  const tail = classTailOf(source, null);

  return tail === null ? null : `${codeAboveOf(source, null)}\n${tail.trim()}`;
};

/** The component source text for a template's imports (no `styleUrl` when not `styled`), keeping the class body (from the `{` after the class name) of `source`; one that `isCheckedWithPage` has no signal for all it shows, so Angular checks it whenever its page is; `null` when `source` holds no class declaration to keep. */
export function designSourceOf({
  className,
  selector,
  imports,
  source = null,
  files,
  studioImports = [],
  styled = true,
  bausteine = [],
  isBaustein = false,
  isCheckedWithPage = false,
  dataSets = null,
}) {
  const written = classTailOf(source, className);
  if (written === null) return null;
  const at = written.indexOf('{');
  const body = dataSets ? withDataMembersOf(written.slice(at), dataSets.read, dataSets.ids) : written.slice(at);
  const tail = written.slice(0, at) + body;
  const above = codeAboveOf(source, className);
  const read = `${above}\n${tail}`;
  const isNamed = (name) => new RegExp(`\\b${name}\\b`, 'u').test(body);
  const core = CORE_NAMES.filter(isNamed);
  const kept = keptImportsOf(source, className);
  const isDeclaredAbove = (name) => new RegExp(`\\b${name}\\b`, 'u').test(`${above}\n${kept.join('\n')}`);
  const coreNames = withNamesOf(
    withNamesOf(
      [...(isCheckedWithPage ? ['ChangeDetectionStrategy'] : []), 'Component', ...core],
      usedNamesOf(source, className, '@angular/core', read),
    ),
    CORE_TYPES.filter((name) => isNamed(name) && !isDeclaredAbove(name)).map((name) => `type ${name}`),
  );
  const sdkImports = sdkImportStatementsOf(imports, (from, names) =>
    withNamesOf(names, usedNamesOf(source, className, from, read)),
  );
  const authored = new Set(kept.flatMap(studioNamesOf).map(localNameOf));
  const helpers = [
    ...(new RegExp(`\\b${ROWS_HELPER}\\(`, 'u').test(body) ? [ROWS_HELPER] : []),
    ...(isNamed(ROW_TYPE) ? [`type ${ROW_TYPE}`] : []),
  ];
  const look = isBaustein ? hostClassesOf(source).map(hostClassEntryOf) : [];
  const generated = [...studioImports, ...helpers].filter((name) => !authored.has(localNameOf(name)));

  return [
    `import { ${coreNames.join(', ')} } from '@angular/core';`,
    ...sdkImports,
    ...(generated.length ? [`import { ${generated.join(', ')} } from '${DESIGN_MODULE}';`] : []),
    ...bausteine.map(({ className: name, from }) => `import { ${name} } from '${from}';`),
    ...kept,
    '',
    ...(above ? [above, ''] : []),
    '@Component({',
    `  selector: '${selector}',`,
    ...(isCheckedWithPage ? ['  changeDetection: ChangeDetectionStrategy.Eager,'] : []),
    `  templateUrl: './${files.template}',`,
    ...(styled ? [`  styleUrl: './${files.style}',`] : []),
    ...(files.free ? [`  host: { 'data-free-body': '' },`] : []),
    // Angular's component id skips styles: equal Bausteine of two products would paint each other's css.
    ...(isBaustein ? [`  host: { ${[`'data-studio-class': '${className}'`, ...look].join(', ')} },`] : []),
    `  imports: [${[...imports, ...studioImports, ...bausteine.map(({ className: name }) => name)].join(', ')}],`,
    '})',
    `export class ${className}${tail.startsWith(' ') ? tail : ` ${tail}`}`,
  ].join('\n');
}

const designSourceOnce = onceByContent(({ dataSets, ...options }) =>
  designSourceOf({ ...options, dataSets: { ids: dataSets.ids, read: new Set(dataSets.read) } }),
);

/** A free variant's component source re-headed for the page folder that adopts it (`page.html`, `page.css`, the page's class and selector), its class body kept; `null` when `html` does not parse or `source` holds no class. */
export function adoptedFreePageSourceOf({ names, html, source }) {
  const read = templateImportsOf(html, 'page.html');
  if (read.error) return null;

  return designSourceOf({
    ...designClassOf(names),
    imports: read.imports,
    studioImports: read.studioImports,
    source,
    files: freeDesignFilesOf('page'),
  });
}

/** The relative import path from the folder `dir` to `file`. */
export const importPathOf = (dir, file) => {
  const path = relative(dir, file).split(sep).join('/');

  return path.startsWith('.') ? path : `./${path}`;
};

const insideOf = (root, path) => path === root || path.startsWith(root + sep);

/** Writes `next` to `file` only while it still holds `expected` (`null`: the file must not exist); `false` when it changed meanwhile. */
export function writeIfUnchanged(file, expected, next) {
  const current = lstatSync(file, { throwIfNoEntry: false }) ? readFileSync(file, 'utf8') : null;
  if (current !== expected) return false;
  rewriting(file, () => writeFileSync(file, next));

  return true;
}

/** The `members` that the class in `source` neither names nor can inherit, each with the data set id it stands for. */
const missingSetsIn = (members, source) => {
  if (/\bextends\b/u.test(source ?? '')) return [];
  const named = withoutDataMembers(source ?? '').split(/[^\w$]+/u);

  return [...members]
    .filter((member) => !named.includes(member))
    .map((member) => ({ member, id: member.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`) }));
};

/** Never in template order: a move that changes this source mounts every frame again, and an undo writes it anew from the template alone. */
const inFixedOrder = (bausteine) => bausteine.toSorted((a, b) => (a.className < b.className ? -1 : 1));

const missingSetErrorOf = ({ member, id, place }) =>
  `Eine Schleife liest "${member}()": dafür fehlt der Datensatz "${id}" (${place}), und die Klasse hat kein "${member}"`;

const WRITE_ATTEMPTS = 5;

/** Whether the class file text `source` is empty, as while a writer is at it. */
export const isEmptyClassSource = (source) => source?.trim() === '';

/** Writes the Studio-owned head of `<dir>/<files.source>` (see `freeDesignFilesOf`) from its template; the agent's class body stays byte for byte. Writes only when the text changes, never through a symlink and (with `root`) never outside `root`, and never over a file that changed since it was read (it retries on the newer content). A loop may read a member of `passed`, which the class gets from its place on the page; a variant it cannot read or keep comes back as `error`, and one whose source is empty as `isBeingWritten`, its file untouched. */
export function scaffoldDesignComponent(
  dir,
  names,
  {
    root = null,
    beforeWrite = null,
    files,
    bausteine = [],
    selector = null,
    body = null,
    isCheckedWithPage = false,
    passed = [],
  } = {},
) {
  const { template: TEMPLATE, style: STYLE, source: SOURCE } = files;
  try {
    if (lstatSync(dir).isSymbolicLink()) return { error: 'Der Ordner ist ein Symlink', written: false };
    if (root && !insideOf(realpathSync(root), realpathSync(dir))) {
      return { error: 'Der Ordner liegt außerhalb des Design-Ordners', written: false };
    }
    const templatePath = join(dir, TEMPLATE);
    if (lstatSync(templatePath).isSymbolicLink()) return { error: `${TEMPLATE} ist ein Symlink`, written: false };
    const style = lstatSync(join(dir, STYLE), { throwIfNoEntry: false });
    if (style?.isSymbolicLink()) {
      return { error: `${STYLE} ist ein Symlink`, written: false };
    }
    const html = readFileSync(templatePath, 'utf8');
    const read = templateImportsOf(html, TEMPLATE, { bausteine });
    if (read.error) return { ...read, written: false };
    const target = join(dir, SOURCE);
    const ids = root ? dataSetIdsIn(root, templatePath) : [];
    const ownSets = ownSetsFileOf(templatePath);
    const setPlaceOf = (id) => (root && ownSets ? relative(root, ownSets).split(sep).join('/') : `data/${id}.json`);
    const reads = dataReadsOf(html, ids);
    for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
      const existing = lstatSync(target, { throwIfNoEntry: false });
      if (existing?.isSymbolicLink()) return { error: `${SOURCE} ist ein Symlink`, written: false };
      const source = existing ? readFileSync(target, 'utf8') : null;
      // Order: a writer empties the file first, so a class written into it now would take the place of theirs.
      if (body === null && isEmptyClassSource(source)) {
        return {
          imports: read.imports,
          unknownElements: read.unknownElements,
          written: false,
          isBeingWritten: true,
        };
      }
      const missing = root
        ? missingSetsIn(reads.foreign, body ?? source).filter(({ member }) => !passed.includes(member))
        : [];
      // The member is written all the same: template HMR draws the new loop with this class, which would throw without it.
      const stubbed = missing.filter(({ member, id }) => /^[a-z][a-z0-9-]*$/u.test(id) && dataMemberOf(id) === member);
      const stubIds = stubbed.map(({ id }) => id);
      const dataSets = { ids: [...ids, ...stubIds], read: [...reads.sets, ...stubIds] };
      const failed = missing.length
        ? {
            error: missing.map((one) => missingSetErrorOf({ ...one, place: setPlaceOf(one.id) })).join('. '),
            missingSets: missing.map(({ id }) => ({ id, place: setPlaceOf(id) })),
          }
        : {};
      const next = designSourceOnce({
        ...designClassOf(names),
        ...(selector ? { selector, isBaustein: true } : {}),
        bausteine: inFixedOrder(read.used ?? []).map((baustein) => ({
          className: baustein.className,
          from: importPathOf(dir, join(baustein.dir, `${baustein.id}.component`)),
        })),
        imports: read.imports,
        source: body ?? source,
        files,
        studioImports: read.studioImports,
        styled: Boolean(style),
        isCheckedWithPage,
        dataSets,
      });
      if (next === null)
        return { error: `${SOURCE} enthält keine Klasse, ihr Inhalt bleibt unverändert`, written: false };
      if (next === source)
        return { imports: read.imports, unknownElements: read.unknownElements, written: false, ...failed };
      beforeWrite?.();
      if (writeIfUnchanged(target, source, next)) {
        return { imports: read.imports, unknownElements: read.unknownElements, written: true, ...failed };
      }
    }

    return { error: `${SOURCE} ändert sich laufend, Studio schreibt sie nicht`, written: false };
  } catch (error) {
    return { error: error.code === 'ENOENT' ? `${TEMPLATE} fehlt` : error.message, written: false };
  }
}
