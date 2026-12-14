import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { SDK_BASE, baseOf } from '../server/sdk-base.mts';
import { agentCommandOf } from '../server/agent-line.mts';
import { discardedPartsOf, importLineOf, mergedNamesOf, mergedPartsOf, openPartsOf } from '../server/merged-parts.mts';
import { boundStateOf, writeNamedPiece } from '../server/named-piece.mts';
import { productWidthsLineOf, productWidthsOf } from '../server/product-widths.mts';
import { controlPartsOf } from '../server/control-parts.mts';
import { installedSdkBundleOf, isThemePart, partSdkUseOf, sdkNameOf } from '../server/sdk-use.mts';
import { sdkPartMatchOf, sdkPartWordsOf } from '../server/sdk-part-names.mts';

const SELECTOR = /\bselector\s*:\s*(['"`])([^'"`]+)\1/gu;

/** @param {string} designRoot */
const projectRootOf = (designRoot) => join(designRoot, '..', '..');

/** @param {string} designRoot @returns {string | null} */
const sdkFesmDirOf = (designRoot) => {
  try {
    const manifest = createRequire(join(projectRootOf(designRoot), 'package.json')).resolve(
      '@ethlete/components/package.json',
    );
    const dir = join(dirname(manifest), 'fesm2022');
    return existsSync(dir) ? dir : null;
  } catch {
    return null;
  }
};

const DECLARATION =
  /static ɵ(cmp|dir): i0\.ɵɵ(?:Component|Directive)Declaration<(\w+), "([^"]*)", (?:never|\[[^\]]*\]), /gu;
const EXPORTED_CLASS = /(?:^\/\*\*((?:[^*]|\*(?!\/))*)\*\/\s*)?^export declare class (\w+)/gmu;
const KEBAB_BOUNDARY = /([a-z0-9])([A-Z])/gu;

/** @typedef {{ className: string | null; selector: string; inputs: string[]; purpose: string; isDirective: boolean | null; content: string[] }} SdkExport */

const purposeOf = (/** @type {string} */ jsdoc) => {
  const [paragraph = ''] = jsdoc
    .replace(/^[ \t]*\* ?/gmu, '')
    .trim()
    .split(/\n\s*\n|(?:^|\n)@/u, 1);
  const description = paragraph
    .replace(/\s+/gu, ' ')
    .replace(/\{@link(?:code)?\s+([^\s}]+)(?:\s+([^}]+))?\s*\}/gu, (_, target, label) => label?.trim() || target)
    .trim();
  return description.match(/^.*?[.!?](?=\s+\p{Lu})/u)?.[0] ?? description;
};

/** @param {string} text @param {number} from @returns {string} the balanced `{...}` starting at the first brace after from */
const braceBlockOf = (text, from) => {
  const start = text.indexOf('{', from);
  let depth = 0;
  for (let index = start; index < text.length; index++) {
    if (text[index] === '{') depth++;
    else if (text[index] === '}' && --depth === 0) return text.slice(start, index + 1);
  }
  return '';
};

/** @param {string} dts @param {number} from the end of a component declaration's inputs @returns {string[]} */
const contentSelectorsAfter = (dts, from) => {
  const outputsBlock = braceBlockOf(dts, from);
  const rest = /^, (?:never|\[(?:"[^"]*"|[^\]"])*\]), (never|\[(?:"[^"]*"|[^\]"])*\])/u.exec(
    dts.slice(dts.indexOf('{', from) + outputsBlock.length),
  )?.[1];
  return rest && rest !== 'never' ? /** @type {string[]} */ (JSON.parse(rest)) : [];
};

/** @param {string[]} selectors @param {string} jsdoc @returns {string[]} the slots, or the templates the example projects when it has none */
const contentOf = (selectors, jsdoc) =>
  selectors.length
    ? selectors
    : [...new Set([...jsdoc.matchAll(/<ng-template (\[?et\w+\]?)/gu)].map(([, slot = '']) => `<ng-template ${slot}>`))];

/** @type {Map<string, Map<string, string>>} */
const typeAliasesByDts = new Map();

/** @param {string} dts @returns {Map<string, string>} each `export type <name> = <type>;` of the declarations */
const typeAliasesOf = (dts) => {
  let aliases = typeAliasesByDts.get(dts);
  if (!aliases) {
    aliases = new Map(
      [...dts.matchAll(/^export type (\w+) = (.+);$/gmu)].map(([, name = '', type = '']) => [name, type]),
    );
    typeAliasesByDts.set(dts, aliases);
  }
  return aliases;
};

/** @param {string} dts @param {string} type a type name or a union of them @returns {string[] | null} its literal values, or null when it has other members */
const literalValuesOf = (dts, type, depth = 0) => {
  if (depth > 3) return null;
  const values = [];
  for (const member of type.split(' | ').map((part) => part.trim())) {
    if (member === 'undefined' || member === 'null') continue;
    if (/^(?:"[^"]*"|'[^']*')$/u.test(member)) {
      values.push(`'${member.slice(1, -1)}'`);
      continue;
    }
    if (!/^\w+$/u.test(member)) return null;
    const alias = typeAliasesOf(dts).get(member);
    if (!alias) return null;
    const object = /^\(typeof (\w+)\)\[keyof typeof \1\]$/u.exec(alias)?.[1];
    if (!object) {
      const nested = literalValuesOf(dts, alias, depth + 1);
      if (!nested) return null;
      values.push(...nested);
      continue;
    }
    const block = new RegExp(`^export declare const ${object}: \\{\\n((?:  .*\\n)+?)\\};`, 'mu').exec(dts)?.[1];
    const members = [...(block ?? '').matchAll(/readonly \w+: ("[^"]*");/gu)].map(
      ([, value = '']) => `'${value.slice(1, -1)}'`,
    );
    if (!members.length) return null;
    values.push(...members);
  }
  return values.length ? values : null;
};

/** @param {string} dts @param {string} className @returns {string | null} the class declaration up to its factory */
const classBodyOf = (dts, className) => {
  const start = dts.indexOf(`export declare class ${className} {`);
  return start === -1 ? null : dts.slice(start, dts.indexOf('static ɵfac', start));
};

/** @param {string} dts @param {string | null} body @param {string} input @returns {string} the input with its allowed values when its type is a literal union */
const inputWithValuesOf = (dts, body, input) => {
  if (body === null) return input;
  const type = new RegExp(
    `^  ${input}: import\\("@angular/core"\\)\\.InputSignal(?:WithTransform)?<(.+?)(?:, [^|]*)?>;$`,
    'mu',
  ).exec(body)?.[1];
  const values = type ? literalValuesOf(dts, type) : null;
  return values ? `${input}: ${values.join(' | ')}` : input;
};

/** @param {string} dts @returns {SdkExport[]} */
const exportsOfDeclarations = (dts) => {
  const jsdocs = new Map([...dts.matchAll(EXPORTED_CLASS)].map(([, jsdoc = '', name = '']) => [name, jsdoc]));
  const purposes = new Map([...jsdocs].map(([name, jsdoc]) => [name, purposeOf(jsdoc)]));
  const found = [];
  for (const match of dts.matchAll(DECLARATION)) {
    const [whole, kind, className = '', selector = ''] = match;
    const purpose = purposes.get(className);
    if (purpose === undefined) continue;
    const inputsFrom = match.index + whole.length;
    const inputsBlock = braceBlockOf(dts, inputsFrom);
    const body = classBodyOf(dts, className);
    const inputs = [...inputsBlock.matchAll(/"alias": "(\w+)"/gu)].map(([, alias = '']) =>
      inputWithValuesOf(dts, body, alias),
    );
    found.push({
      className,
      selector,
      inputs,
      purpose,
      isDirective: kind === 'dir',
      content:
        kind === 'cmp'
          ? contentOf(
              contentSelectorsAfter(dts, dts.indexOf('{', inputsFrom) + inputsBlock.length),
              jsdocs.get(className) ?? '',
            )
          : [],
    });
  }
  return found;
};

/** @param {string} designRoot @returns {SdkExport[]} */
const sdkExportsFromTypes = (designRoot) => {
  try {
    const manifest = createRequire(join(projectRootOf(designRoot), 'package.json')).resolve(
      '@ethlete/components/package.json',
    );
    const types = join(dirname(manifest), 'types', 'ethlete-components.d.ts');
    return existsSync(types) ? exportsOfDeclarations(readFileSync(types, 'utf8')) : [];
  } catch {
    return [];
  }
};

/** @param {string} designRoot @returns {SdkExport[]} */
const sdkExportsFromBundle = (designRoot) => {
  const dir = sdkFesmDirOf(designRoot);
  const found = [];
  for (const file of dir ? readdirSync(dir).filter((entry) => entry.endsWith('.mjs')) : [])
    for (const [, , selector = ''] of readFileSync(join(dir ?? '', file), 'utf8').matchAll(SELECTOR))
      found.push({ className: null, selector, inputs: [], purpose: '', isDirective: null, content: [] });
  return found;
};

/** @type {Map<string, SdkExport[]>} */
const sdkExportsByProject = new Map();

/** The components and directives the project's installed @ethlete/components exports. */
export const sdkExportsOf = (/** @type {string} */ designRoot) => {
  const cached = sdkExportsByProject.get(designRoot);
  if (cached) return cached;
  const fromTypes = sdkExportsFromTypes(designRoot);
  const found = fromTypes.length ? fromTypes : sdkExportsFromBundle(designRoot);
  sdkExportsByProject.set(designRoot, found);
  return found;
};

/** The control parts (select, input, choice, ...) the project's installed @ethlete/components exports. */
export const sdkControlPartsOf = (/** @type {string} */ designRoot) => controlPartsOf(sdkExportsOf(designRoot));

/** @param {string} designRoot @returns {string} */
export const sdkTypesOf = (designRoot) => {
  try {
    const manifest = createRequire(join(projectRootOf(designRoot), 'package.json')).resolve(
      '@ethlete/components/package.json',
    );
    const types = join(dirname(manifest), 'types', 'ethlete-components.d.ts');
    return existsSync(types) ? readFileSync(types, 'utf8') : '';
  } catch {
    return '';
  }
};

const iconConstOf = (/** @type {string} */ name) =>
  `${name.replace(/^et-/u, '').replace(/-/gu, '_').toUpperCase()}_ICON`;

/**
 * The built-in icon names the project's installed @ethlete/components ships, each with the constant that registers it.
 * @param {string} designRoot
 * @returns {{ name: string; constant: string | null }[]}
 */
const sdkIconsOf = (designRoot) => {
  const dts = sdkTypesOf(designRoot);
  const names = /ET_BUILT_IN_ICON_NAMES: readonly \[([^\]]*)\]/u.exec(dts)?.[1] ?? '';
  return [...names.matchAll(/"([^"]+)"/gu)].map(([, name = '']) => ({
    name,
    constant: dts.includes(`export declare const ${iconConstOf(name)}: IconDefinition`) ? iconConstOf(name) : null,
  }));
};

/** The kebab-case names a selector answers to: `et-button` for `[et-button]`, `et-tooltip` for `[etTooltip]`. */
const selectorNamesOf = (/** @type {string} */ selector) =>
  [...selector.matchAll(/[A-Za-z][\w-]*/gu)].map(([token]) => token.replace(KEBAB_BOUNDARY, '$1-$2').toLowerCase());

/** @typedef {SdkExport & { name: string }} SdkComponentUse */

/**
 * The @ethlete/components pieces a merged part uses, each named without `et-` (`button` for `[et-button]`): a piece
 * counts only when a component of the part imports it and its selector matches an element of that component's
 * template. An import alone does not count (every direction shell imports ButtonComponent), nor does a theme
 * foundation's example markup.
 * @param {string} designRoot
 * @param {string} product
 * @param {string} part
 * @returns {SdkComponentUse[]}
 */
export const sdkComponentsOf = (designRoot, product, part) => {
  const dir = join(designRoot, product, part);
  if (isThemePart(dir)) return [];
  const bundle = installedSdkBundleOf(projectRootOf(designRoot));
  /** @type {Map<string, SdkExport>} */
  const byClass = new Map();
  for (const { className, selector } of bundle?.declarations.values() ?? [])
    byClass.set(className, { className, selector, inputs: [], purpose: '', isDirective: null, content: [] });
  for (const sdkExport of sdkExportsOf(designRoot))
    if (sdkExport.className) byClass.set(sdkExport.className, sdkExport);
  const selectors = new Map([...byClass].map(([className, { selector }]) => [className, selector]));
  const found = new Map();
  for (const className of partSdkUseOf(dir, selectors, bundle).classes) {
    const sdkExport = byClass.get(className);
    const name = sdkExport && sdkNameOf(sdkExport.selector);
    if (sdkExport && name && !found.has(name)) found.set(name, { ...sdkExport, name });
  }
  return [...found.values()];
};

/**
 * The first element of the part's markup that carries the SDK selector `et-<name>`, its bindings dropped and each
 * interpolation replaced by its first string literal (else its first name) so it renders on its own; null when the part
 * holds none.
 * @param {string} source
 * @param {string} name
 */
export const sdkUsageMarkupOf = (source, name) => {
  const tag = `et-${name}`;
  const element = [
    new RegExp(`<(${tag})\\b[^>]*(?<!\\/)>[\\s\\S]*?</${tag}>`, 'u').exec(source),
    new RegExp(`<([a-z][\\w-]*)\\b[^>]*\\s${tag}\\b[^>]*(?<!\\/)>[\\s\\S]*?</\\1>`, 'u').exec(source),
    new RegExp(`<(${tag})\\b[^>]*/>`, 'u').exec(source),
  ]
    .flatMap((match) => (match ? [match] : []))
    .sort((a, b) => a.index - b.index)[0];
  return element
    ? element[0]
        .replace(/\s[[(][^\s=>]+="[^"]*"/gu, '')
        .replace(
          /\{\{([^}]*)\}\}/gu,
          (_, expression) => /(['"])(.*?)\1/u.exec(expression)?.[2] ?? /[A-Za-z_$][\w$]*/u.exec(expression)?.[0] ?? '',
        )
    : null;
};

/**
 * The opening tag of the first element of the part's markup that carries the SDK selector `et-<name>`, its bindings
 * kept and the selector attribute moved behind the tag name; null when the part holds none.
 * @param {string} source
 * @param {string} name
 */
export const sdkUsageTagOf = (source, name) => {
  const tag = `et-${name}`;
  const opening =
    new RegExp(`<${tag}\\b[^>]*>`, 'u').exec(source) ??
    new RegExp(`<[a-z][\\w-]*\\b[^>]*\\s${tag}(?![\\w=-])[^>]*>`, 'u').exec(source);
  if (!opening) return null;
  const [whole] = opening;
  if (whole.startsWith(`<${tag}`)) return whole;
  const element = /^<[a-z][\w-]*/u.exec(whole)?.[0] ?? '';
  const rest = whole.slice(element.length).replace(new RegExp(`\\s${tag}(?![\\w=-])`, 'u'), '');
  return `${element} ${tag}${rest}`;
};

const SOURCE_TEMPLATE = /\btemplate\s*:\s*`([^`]*)`/u;
const SOURCE_IMPORTS = /\bimports\s*:\s*\[([^\]]*)\]/u;
const NAMED_IMPORT = /\bimport\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/gu;

/** @param {string} dir @returns {string[]} */
const sourceFilesOf = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? sourceFilesOf(join(dir, entry.name))
          : entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') && !entry.name.endsWith('.stories.ts')
            ? [join(dir, entry.name)]
            : [],
      )
    : [];

/**
 * The inline template of `className` in the SDK checkout's `libs/components/src`, with an import line for every entry
 * of its `imports` (a relative one from `@ethlete/components`); null when the source or one import is not found.
 * @param {string} sdkRoot
 * @param {string} className
 * @returns {{ template: string; names: string[]; importLines: string[] } | null}
 */
export const sdkTemplateOf = (sdkRoot, className) => {
  const declaration = new RegExp(`\\bexport\\s+class\\s+${className}\\b`, 'u');
  const file = sourceFilesOf(join(sdkRoot, 'libs', 'components', 'src')).find((entry) =>
    declaration.test(readFileSync(entry, 'utf8')),
  );
  if (!file) return null;
  const source = readFileSync(file, 'utf8');
  const decorator = source.slice(0, declaration.exec(source)?.index ?? 0);
  const template = SOURCE_TEMPLATE.exec(decorator)?.[1];
  if (template === undefined) return null;
  const names = (SOURCE_IMPORTS.exec(decorator)?.[1] ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .flatMap((match) => (match ? [match] : []));
  const modules = new Map();
  for (const [, clause = '', from = ''] of source.matchAll(NAMED_IMPORT))
    for (const imported of clause.split(',').map(
      (entry) =>
        entry
          .trim()
          .split(/\s+as\s+/u)
          .at(-1) ?? '',
    ))
      if (imported) modules.set(imported, from.startsWith('.') ? '@ethlete/components' : from);
  if (names.some((entry) => !modules.has(entry))) return null;
  const byModule = new Map();
  for (const entry of names) byModule.set(modules.get(entry), [...(byModule.get(modules.get(entry)) ?? []), entry]);
  return {
    template,
    names,
    importLines: [...byModule].map(([from, list]) => `import { ${list.join(', ')} } from '${from}';`),
  };
};

export { SDK_BASE };

/**
 * Whether the product builds on the SDK: its `base` in `.ethlete/design/config.json` is `@ethlete/components`.
 * @param {string} designRoot
 * @param {string} product
 */
export const buildsOnSdk = (designRoot, product) => {
  const file = join(designRoot, 'config.json');
  if (!existsSync(file)) return false;
  const config = /** @type {{ products?: Record<string, { base?: string }> }} */ (
    JSON.parse(readFileSync(file, 'utf8'))
  );
  return baseOf(config.products?.[product]) === 'sdk';
};

/** @param {string} designRoot */
export const hasSdkComponents = (designRoot) => sdkFesmDirOf(designRoot) !== null;

/**
 * The direction and round a merged part was merged from, as ` (from direction l, r4)`; empty for an older entry.
 * @param {import('../server/merged-parts.mts').MergedName | undefined} entry
 */
export const mergedSourceOf = (entry) =>
  entry?.variant ? ` (from direction ${entry.variant}${entry.round ? `, ${entry.round}` : ''})` : '';

/** @param {string} name */
export const partNameOf = (name) => name.trim().toLowerCase().replace(/^et-/u, '').replace(/_/gu, '-');

/** @typedef {{ name: string; constant: string | null }} SdkIcon */

/** @typedef {import('../server/sdk-part-names.mts').SdkPartMatch} SdkPartMatch */

/** @typedef {{ kind: 'merged'; part: string; source: string; pieces: string[]; valueImports: string[] } | { kind: 'open'; part: string; sketch: string; pieces: string[] } | { kind: 'board'; part: string; source: string; product: string; state: string | undefined } | { kind: 'theme'; part: string; source: string } | { kind: 'sdk'; hits: SdkExport[]; icons: SdkIcon[]; via?: SdkPartMatch } | { kind: 'missing'; catalog: SdkExport[]; icons: SdkIcon[]; maybe?: SdkPartMatch } | { kind: 'discarded'; target: string; from: string; reason: string; catalog: SdkExport[]; icons: SdkIcon[] }} FoundPart */

/** @param {ts.BindingName} binding @returns {string[]} */
const bindingNamesOf = (binding) =>
  ts.isIdentifier(binding)
    ? [binding.text]
    : binding.elements.flatMap((element) => (ts.isBindingElement(element) ? bindingNamesOf(element.name) : []));

/** @param {import('../server/merged-parts.mts').MergedPart} part */
const foundationImportsOf = (part) => {
  const source = ts.createSourceFile(part.file, readFileSync(part.file, 'utf8'), ts.ScriptTarget.Latest);
  const pieceNames = new Set(part.exports.filter(({ isDefault }) => !isDefault).map(({ name }) => name));
  const helpers = new Set();
  const collections = new Set();
  const values = new Set();

  for (const statement of source.statements) {
    if (ts.isExportDeclaration(statement) && !statement.isTypeOnly && statement.exportClause) {
      const clause = statement.exportClause;
      if (ts.isNamespaceExport(clause)) values.add(clause.name.text);
      else for (const element of clause.elements) if (!element.isTypeOnly) values.add(element.name.getText(source));
    }

    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
    if (!modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (modifiers.some(({ kind }) => kind === ts.SyntaxKind.DefaultKeyword)) continue;

    if (ts.isVariableStatement(statement)) {
      for (const { name, initializer } of statement.declarationList.declarations) {
        const group =
          initializer && (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
            ? helpers
            : initializer && ts.isArrayLiteralExpression(initializer)
              ? collections
              : values;
        for (const binding of bindingNamesOf(name)) group.add(binding);
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.name) helpers.add(statement.name.text);
    else if ((ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)) && statement.name)
      values.add(statement.name.text);
  }

  pieceNames.add('default');
  const primary = new Set([...helpers, ...collections].filter((name) => !pieceNames.has(name)));
  const additional = [...values].filter((name) => !primary.has(name) && !pieceNames.has(name));
  return [[...primary], additional]
    .filter((names) => names.length)
    .map((names) => `import { ${names.join(', ')} } from '${part.importPath}'`);
};

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} name
 * @returns {FoundPart & { widthsLine?: string }}
 */
export const lookupPart = (designRoot, product, name) => {
  const found = findPart(designRoot, product, name);
  const part = 'part' in found ? found.part : partNameOf(name);
  return part.startsWith('pages/') ? { ...found, widthsLine: pageWidthsLineOf(designRoot, product, part) } : found;
};

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} part
 */
const pageWidthsLineOf = (designRoot, product, part) => {
  try {
    return `${part} widths: ${productWidthsLineOf(productWidthsOf(designRoot, product))}; draw every direction in each of them`;
  } catch (error) {
    return `${part} widths: ${error instanceof Error ? error.message : String(error)}`;
  }
};

/** @param {SdkExport[]} sdk @param {string} part */
const sdkHitsOf = (sdk, part) => sdk.filter(({ selector }) => selectorNamesOf(selector).includes(`et-${part}`));

/** @param {SdkExport[]} sdk @returns {Set<string>} the SDK part names (`carousel` for `et-carousel` and `[etCarousel]`) */
const sdkPartNamesOf = (sdk) =>
  new Set(
    sdk.flatMap(({ selector }) =>
      selectorNamesOf(selector).flatMap((name) => (name.startsWith('et-') ? [name.slice('et-'.length)] : [])),
    ),
  );

/**
 * The SDK components and directives a building block's name names, when the product builds on the SDK: those whose
 * selector is `et-<name>`, else those its words or a synonym name for sure (`hero-carousel` → `et-carousel`, with
 * `via`); `maybe` names the SDK parts a word names only sometimes (`slider`).
 * @param {string} designRoot
 * @param {string} product
 * @param {string} name
 * @returns {{ hits: SdkExport[]; via: SdkPartMatch | null; maybe: SdkPartMatch | null }}
 */
export const sdkPartsNamedBy = (designRoot, product, name) => {
  const wanted = partNameOf(name);
  if (!buildsOnSdk(designRoot, product)) return { hits: [], via: null, maybe: null };
  const sdk = sdkExportsOf(designRoot);
  const exact = sdkHitsOf(sdk, wanted);
  if (exact.length || wanted.includes('/')) return { hits: exact, via: null, maybe: null };
  const { sure, maybe } = sdkPartMatchOf(wanted, sdkPartNamesOf(sdk));
  const hits = (sure?.parts ?? []).flatMap((part) => sdkHitsOf(sdk, part));

  return { hits: [...new Set(hits)], via: hits.length ? sure : null, maybe };
};

/**
 * One line per word of a sketch brief that names an SDK part, with the part and its import; empty when the product
 * does not build on the SDK or no word names one.
 * @param {string} designRoot
 * @param {string} product
 * @param {string} brief
 */
export const briefSdkLinesOf = (designRoot, product, brief) => {
  if (!buildsOnSdk(designRoot, product)) return [];
  const sdk = sdkExportsOf(designRoot);
  const lines = sdkPartWordsOf(brief, sdkPartNamesOf(sdk)).map(({ word, parts, sure }) => {
    const named = parts.map((part) => `components/${part}`).join(' or ');
    if (!sure) return `  ${word}: maybe ${named}; run lookup ${parts[0]} and check whether it fits`;
    const classes = [
      ...new Set(parts.flatMap((part) => sdkHitsOf(sdk, part)).flatMap(({ className }) => className ?? [])),
    ];
    return `  ${word}: ${named}${classes.length ? ` (import { ${classes.join(', ')} } from '@ethlete/components')` : ''}`;
  });

  return lines.length
    ? [
        'SDK parts for the building blocks of the brief: use each as it is, or as the base of an own part; never rebuild it (ready refuses a rebuild):',
        ...lines,
      ]
    : [];
};

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} name
 * @returns {FoundPart}
 */
const findPart = (designRoot, product, name) => {
  const wanted = partNameOf(name);
  const isWanted = (/** @type {string} */ part) => part === wanted || part.split('/')[1] === wanted;
  const names = mergedNamesOf(designRoot, product);
  const sourceOf = (/** @type {string} */ part) => mergedSourceOf(names.find((entry) => entry.part === part));
  const theme = names.find(({ part, isTheme }) => isTheme && isWanted(part));
  if (theme) return { kind: 'theme', part: theme.part, source: sourceOf(theme.part) };
  const mergedOf = () => mergedPartsOf(designRoot, product).find(({ part }) => isWanted(part));
  const found = mergedOf();
  const isPage = found?.part.startsWith('pages/');
  const valueImports = found?.part.startsWith('foundations/') ? foundationImportsOf(found) : [];
  const merged = found && !valueImports.length && writeNamedPiece(product, found) ? mergedOf() : found;
  if (merged) {
    const pieces = merged.exports
      .filter(({ isDefault }) => !isDefault)
      .map((partExport) => importLineOf(merged, partExport));
    const source = sourceOf(merged.part);
    return pieces.length || valueImports.length || isPage
      ? { kind: 'merged', part: merged.part, source, pieces, valueImports }
      : {
          kind: 'board',
          part: merged.part,
          source,
          product,
          state: boundStateOf(readFileSync(merged.file, 'utf8'), merged.part),
        };
  }
  const open = openPartsOf(designRoot, product).find(({ part }) => isWanted(part));
  if (open) {
    const named = open.exports.filter(({ isDefault }) => !isDefault);
    const pieces = (named.length ? named : open.exports).map((partExport) => importLineOf(open, partExport));
    return { kind: 'open', part: open.part, sketch: open.sketch, pieces };
  }
  const onSdk = buildsOnSdk(designRoot, product);
  const sdk = onSdk ? sdkExportsOf(designRoot) : [];
  const icons = onSdk ? sdkIconsOf(designRoot) : [];
  const { hits, via, maybe } = sdkPartsNamedBy(designRoot, product, name);
  if (hits.length) return { kind: 'sdk', hits, icons, ...(via ? { via } : {}) };
  const catalog = sdk.filter(({ isDirective }) => !isDirective);
  const discarded = discardedPartsOf(designRoot, product).find(({ name: target }) => isWanted(target));
  return discarded
    ? { kind: 'discarded', target: discarded.name, from: discarded.from, reason: discarded.reason, catalog, icons }
    : { kind: 'missing', catalog, icons, ...(maybe ? { maybe } : {}) };
};

/**
 * @param {{ part: string; source: string; product: string; state: string | undefined }} found
 * @param {string} name
 */
export const boardEditLineOf = (found, name) =>
  `${name}: merged ${found.part}${found.source} ${
    found.state ? `binds component state (${found.state}), so it has` : 'has'
  } no piece to import: run ${agentCommandOf()} edit --product ${found.product} --part ${found.part} ` +
  'and apply the note "give it inputs for use on <page or parent>"; never a sub-sketch.';

/** @param {string[]} content */
const contentNoteOf = (content) =>
  content.length && !content.includes('*') ? `; content: only ${content.join(', ')}; any other child is dropped` : '';

/** @param {SdkExport} sdkExport */
const catalogLineOf = ({ className, selector, purpose, content, inputs }) => {
  const note = contentNoteOf(content).slice(2);
  const about = purpose && note ? `${purpose} C${note.slice(1)}` : purpose || note;
  const choices = inputs.filter((input) => input.includes(': '));
  const values = choices.length ? `inputs ${choices.join(', ')}` : '';
  const importLine = className ? `import { ${className} } from '@ethlete/components'` : '';
  const described = [about, values, importLine].filter(Boolean).join('; ');
  return `  ${selector}${described ? `: ${described}` : ''}`;
};

/**
 * How an `[etIcon]` content slot of a listed SDK component takes its icon; empty when no listed one has such a slot.
 * @param {[string, ReturnType<typeof lookupPart>][]} looked
 * @param {SdkExport[]} listed
 */
const iconSlotLineOf = (looked, listed) => {
  if (!listed.some(({ content }) => content.includes('[etIcon]'))) return [];
  const icons = looked.flatMap(([, found]) => ('icons' in found ? found.icons : []));
  const example = icons.find(({ constant }) => constant);
  const shipped = example?.constant
    ? `<i etIcon="${example.name}"></i> with provideIcons(${example.constant}) in the component's providers and ` +
      `IconDirective in its imports (import { IconDirective, provideIcons, ${example.constant} } from '@ethlete/components'); ` +
      `the SDK ships ${[...new Set(icons.map(({ name }) => name))].join(', ')} (each as <NAME>_ICON). Any other icon: `
    : "import { IconDirective, provideIcons } from '@ethlete/components'; IconDirective in the imports, the icon " +
      'registered in the providers with ';
  return [
    `Icons for an [etIcon] slot: ${shipped}provideIcons({ name: '<name>', data: '<svg xmlns="http://www.w3.org/2000/svg" ` +
      `width="100%" height="100%" viewBox="…">…</svg>' }) and <i etIcon="<name>"></i>; its colours currentColor.`,
  ];
};

/**
 * @param {ReturnType<typeof lookupPart>} found
 * @param {string} name
 */
export const lookupLinesOf = (found, name) => {
  if (found.kind === 'merged') {
    const summary = `${name}: merged ${found.part}${found.source}`;
    const imports = [found.pieces.join(' or '), ...found.valueImports].filter(Boolean).join('; ');
    return [`${summary}${imports ? `: ${imports}` : ''}; do not sub-sketch it`];
  }
  if (found.kind === 'open')
    return [
      `${name}: open ${found.part} in sketch ${found.sketch}, not merged yet` +
        `${found.pieces.length ? `: ${found.pieces.join(' or ')}` : ''}; import it, never draw it again; do not sub-sketch it`,
    ];
  if (found.kind === 'board') return [boardEditLineOf(found, name)];
  if (found.kind === 'theme')
    return [
      `${name}: merged theme part ${found.part}${found.source}: its tokens reach every cell; do not sub-sketch it; ` +
        `change it with edit --part ${found.part}`,
    ];
  if (found.kind === 'sdk') {
    const via = found.via;
    const named = via
      ? ` ${namedPartsOf(via)} (${via.words.map((word) => JSON.stringify(word)).join(', ')} in the name)`
      : '';
    const ownPart = via
      ? `an own ${name} takes it as its base and draws it inside; never rebuild it (ready refuses a rebuild)`
      : "else sketch the product's own part";
    return found.hits.map(({ className, selector, inputs, purpose, content }) => {
      const origin = className
        ? `import { ${className} } from '@ethlete/components'; selector ${selector}`
        : `selector ${selector}`;
      const inputsLine = `${inputs.length ? `; inputs ${inputs.join(', ')}` : ''}${contentNoteOf(content)}`;
      const guidance = purpose
        ? `; purpose: ${purpose.replace(/([^.!?])$/u, '$1.')} Fits? Use it; ${ownPart}`
        : `: fits? use it; ${ownPart}`;
      return `${name}: sdk${named}, in @ethlete/components: ${origin}${inputsLine}${guidance}`;
    });
  }
  if (found.kind === 'discarded')
    return [
      `${name}: discarded ${found.target} in ${found.from}: ${JSON.stringify(found.reason)}; never sub-sketch it ` +
        'again: propose an SDK control for its job, or go on without it',
    ];
  const maybe = found.maybe ? [maybeLineOf(found.maybe, name)] : [];
  if (found.catalog.length)
    return [
      `${name}: missing: no SDK name match. Review @ethlete/components:`,
      ...maybe,
      ...found.catalog.map(catalogLineOf),
    ];
  return [`${name}: missing: create --parent a sub-sketch for it`, ...maybe];
};

/** @param {SdkPartMatch} match */
const namedPartsOf = ({ parts }) => parts.map((part) => `components/${part}`).join(' or ');

/** @param {SdkPartMatch} maybe @param {string} name */
const maybeLineOf = (maybe, name) =>
  `${name}: maybe ${namedPartsOf(maybe)} (${maybe.words.map((word) => JSON.stringify(word)).join(', ')} in the name): ` +
  `run lookup ${maybe.parts[0]}; if one fits, use it or build ${name} on it`;

/** @param {[string, ReturnType<typeof lookupPart>][]} looked @param {string} [insteadOf] */
export const lookupNextLineOf = (looked, insteadOf) => {
  const edited = looked.filter(([, found]) => found.kind === 'board');
  const subSketched = looked.filter(([, found]) => found.kind === 'missing');
  const discarded = looked.filter(([, found]) => found.kind === 'discarded');
  const reusable = looked.filter(
    ([, found]) =>
      found.kind === 'theme' ||
      found.kind === 'sdk' ||
      found.kind === 'open' ||
      (found.kind === 'merged' && (found.pieces.length || found.valueImports.length)),
  );
  const catalog = looked.some(([, found]) => found.kind === 'missing' && found.catalog.length);
  const chooseSdk = catalog ? 'use an SDK component that fits, or ' : '';
  const editNames = edited.map(([name]) => name).join(', ');
  const subSketchedNames = subSketched.map(([name]) => name).join(', ');
  const parts = [
    ...(subSketched.length && insteadOf
      ? [
          `the user discarded ${insteadOf}: use an SDK component that fits for ${subSketchedNames}, or go on without ` +
            'it; never a new part or a sub-sketch',
        ]
      : []),
    ...(subSketched.length && !insteadOf
      ? [
          `${chooseSdk}create --parent a sub-sketch for ${subSketchedNames} and import ` +
            'its piece; never draw it inline in a part (a page draws it in place and names it in ready --blocks)',
        ]
      : []),
    ...(edited.length ? [`edit ${editNames} (never a sub-sketch)`] : []),
    ...(discarded.length
      ? [`no sub-sketch for ${discarded.map(([name]) => name).join(', ')}: propose the SDK control or go on without it`]
      : []),
  ];

  return parts.length
    ? `Next: ${parts.join('; ')}${reusable.length ? '; import or use the others' : ''}.`
    : `Next: ${reusable.length === looked.length ? 'import or use each of them; ' : ''}no sub-sketch needed.`;
};

const LOOKUP_KIND_ORDER = ['merged', 'open', 'board', 'theme', 'sdk', 'missing', 'discarded'];

/** @param {string} text */
const nameWordsOf = (text) =>
  text
    .replace(KEBAB_BOUNDARY, '$1-$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/u)
    .filter((word) => word.length > 1 && word !== 'et')
    .map((word) => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word));

/**
 * The catalog entries whose selector shares a word with one of the names (`poster-card` → `et-card`, `et-match-card`),
 * and those that hold only an icon (`search` → `[et-icon-button]`).
 * @param {SdkExport[]} catalog
 * @param {string[]} names
 */
const catalogMatchesOf = (catalog, names) => {
  const wanted = new Set(names.flatMap((name) => nameWordsOf(partNameOf(name))));
  return catalog.filter(
    ({ selector, content }) =>
      (content.length === 1 && content[0] === '[etIcon]') ||
      selectorNamesOf(selector)
        .flatMap(nameWordsOf)
        .some((word) => wanted.has(word)),
  );
};

/**
 * The lookup output starts with the product's own hits and their users, then SDK and missing hits. The `Next:` line
 * precedes the remaining SDK hit details and, for a missing part, the SDK components whose selector shares a word with
 * its name; `fullCatalog` lists the whole SDK catalog instead. `insteadOf` names a discarded part whose job the names
 * take over, so a missing name gets no sub-sketch.
 * @param {[string, ReturnType<typeof lookupPart>][]} looked
 * @param {Map<string, string[]>} usersByPart
 * @param {{ fullCatalog?: boolean; insteadOf?: string }} [options]
 */
export const lookupOutputOf = (looked, usersByPart, { fullCatalog = false, insteadOf } = {}) => {
  const ordered = [...looked].sort(
    ([, a], [, b]) => LOOKUP_KIND_ORDER.indexOf(a.kind) - LOOKUP_KIND_ORDER.indexOf(b.kind),
  );
  const summaries = ordered.flatMap(([name, found]) => {
    const summary =
      found.kind === 'missing' && found.catalog.length
        ? `${name}: missing: no SDK name match (SDK components below)`
        : found.kind === 'missing' && insteadOf
          ? `${name}: missing; no SDK name match`
          : (lookupLinesOf(found, name)[0] ?? '');
    const usedBy = 'part' in found ? [`Used by: ${usersByPart.get(found.part)?.join(', ') || 'none'}`] : [];
    const maybe = found.kind === 'missing' && found.maybe ? [maybeLineOf(found.maybe, name)] : [];

    return [summary, ...maybe, ...usedBy, ...(found.widthsLine ? [found.widthsLine] : [])];
  });
  const hitDetails = ordered.flatMap(([name, found]) =>
    found.kind === 'sdk' ? lookupLinesOf(found, name).slice(1) : [],
  );
  const unmatched = ordered.filter(
    ([, found]) => (found.kind === 'missing' || found.kind === 'discarded') && found.catalog.length,
  );
  const catalog = unmatched[0]?.[1];
  const fullList = catalog && 'catalog' in catalog ? catalog.catalog : [];
  const unmatchedNames = unmatched.map(([name]) => name);
  const shown = fullCatalog ? fullList : catalogMatchesOf(fullList, unmatchedNames);
  const fullListLine = `Full SDK catalog: ${agentCommandOf()} lookup --catalog${insteadOf ? ` --instead-of ${insteadOf}` : ''} ${unmatchedNames.join(' ')}`;
  const catalogLines = !fullList.length
    ? []
    : fullCatalog
      ? ['Review @ethlete/components:', ...shown.map(catalogLineOf)]
      : shown.length
        ? [
            `SDK components whose selector shares a word with ${unmatchedNames.join(', ')}, and those that hold only an icon:`,
            ...shown.map(catalogLineOf),
            fullListLine,
          ]
        : [`No SDK selector shares a word with ${unmatchedNames.join(', ')}.`, fullListLine];
  const listed = ordered.flatMap(([, found]) => (found.kind === 'sdk' ? found.hits : []));
  const iconLine = iconSlotLineOf(ordered, [...listed, ...shown]);
  return [...summaries, lookupNextLineOf(looked, insteadOf), ...hitDetails, ...catalogLines, ...iconLine];
};
