import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { importLineOf, mergedNamesOf, mergedPartsOf } from '../server/merged-parts.mts';
import { writeNamedPiece } from '../server/named-piece.mts';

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

/** @typedef {{ className: string | null; selector: string; inputs: string[]; purpose: string; isDirective: boolean | null }} SdkExport */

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

/** @param {string} dts @returns {SdkExport[]} */
const exportsOfDeclarations = (dts) => {
  const purposes = new Map(
    [...dts.matchAll(EXPORTED_CLASS)].map(([, jsdoc = '', name = '']) => [name, purposeOf(jsdoc)]),
  );
  const found = [];
  for (const match of dts.matchAll(DECLARATION)) {
    const [whole, kind, className = '', selector = ''] = match;
    const purpose = purposes.get(className);
    if (purpose === undefined) continue;
    const inputs = [...braceBlockOf(dts, match.index + whole.length).matchAll(/"alias": "(\w+)"/gu)].map(
      ([, alias = '']) => alias,
    );
    found.push({ className, selector, inputs, purpose, isDirective: kind === 'dir' });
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
      found.push({ className: null, selector, inputs: [], purpose: '', isDirective: null });
  return found;
};

/** @type {Map<string, SdkExport[]>} */
const sdkExportsByProject = new Map();

/** The components and directives the project's installed @ethlete/components exports. */
const sdkExportsOf = (/** @type {string} */ designRoot) => {
  const cached = sdkExportsByProject.get(designRoot);
  if (cached) return cached;
  const fromTypes = sdkExportsFromTypes(designRoot);
  const found = fromTypes.length ? fromTypes : sdkExportsFromBundle(designRoot);
  sdkExportsByProject.set(designRoot, found);
  return found;
};

/** The kebab-case names a selector answers to: `et-button` for `[et-button]`, `et-tooltip` for `[etTooltip]`. */
const selectorNamesOf = (/** @type {string} */ selector) =>
  [...selector.matchAll(/[A-Za-z][\w-]*/gu)].map(([token]) => token.replace(KEBAB_BOUNDARY, '$1-$2').toLowerCase());

const INLINE_TEMPLATE = /\btemplate\s*:\s*`([^`]*)`/gu;
const ET_NAME = /(?<=[<\s[])et(?:-[a-z][\w-]*|[A-Z]\w*)/gu;

/** @typedef {SdkExport & { name: string }} SdkComponentUse */

/**
 * The @ethlete/components pieces a merged part uses by tag or attribute in its templates (inline or .html), each named
 * without `et-` (`button` for `[et-button]`). An import alone does not count: every direction shell imports
 * ButtonComponent.
 * @param {string} designRoot
 * @param {string} product
 * @param {string} part
 * @returns {SdkComponentUse[]}
 */
export const sdkComponentsOf = (designRoot, product, part) => {
  const dir = join(designRoot, product, part);
  const source = existsSync(dir)
    ? readdirSync(dir)
        .flatMap((file) => {
          if (file.endsWith('.html')) return [readFileSync(join(dir, file), 'utf8')];
          if (!file.endsWith('.ts')) return [];
          return [...readFileSync(join(dir, file), 'utf8').matchAll(INLINE_TEMPLATE)].map(([, template]) => template);
        })
        .join('\n')
    : '';
  const written = new Set([...source.matchAll(ET_NAME)].map(([name]) => name));
  const used = new Set([...written].map((name) => name.replace(KEBAB_BOUNDARY, '$1-$2').toLowerCase()));
  const isWritten = (/** @type {SdkExport} */ { selector }) =>
    [...selector.matchAll(/[A-Za-z][\w-]*/gu)].some(([token]) => written.has(token));
  const found = new Map();
  for (const sdkExport of sdkExportsOf(designRoot)) {
    const name = selectorNamesOf(sdkExport.selector).find((entry) => entry.startsWith('et-') && used.has(entry));
    if (name && (!found.has(name) || (isWritten(sdkExport) && !isWritten(found.get(name)))))
      found.set(name, { ...sdkExport, name: name.slice('et-'.length) });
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
  const element =
    new RegExp(`<(${tag})\\b[^>]*>[\\s\\S]*?</${tag}>`, 'u').exec(source) ??
    new RegExp(`<([a-z][\\w-]*)\\b[^>]*\\s${tag}\\b[^>]*>[\\s\\S]*?</\\1>`, 'u').exec(source);
  return element
    ? element[0]
        .replace(/\s[[(][^\s=>]+="[^"]*"/gu, '')
        .replace(
          /\{\{([^}]*)\}\}/gu,
          (_, expression) => /(['"])(.*?)\1/u.exec(expression)?.[2] ?? /[A-Za-z_$][\w$]*/u.exec(expression)?.[0] ?? '',
        )
    : null;
};

export const SDK_BASE = '@ethlete/components';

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
  return config.products?.[product]?.base === SDK_BASE;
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

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} name
 * @returns {{ kind: 'merged'; part: string; source: string; pieces: string[] } | { kind: 'board'; part: string; source: string } | { kind: 'theme'; part: string; source: string } | { kind: 'sdk'; hits: SdkExport[] } | { kind: 'missing'; catalog: SdkExport[] }}
 */
export const lookupPart = (designRoot, product, name) => {
  const wanted = partNameOf(name);
  const isWanted = (/** @type {string} */ part) => part === wanted || part.split('/')[1] === wanted;
  const names = mergedNamesOf(designRoot, product);
  const sourceOf = (/** @type {string} */ part) => mergedSourceOf(names.find((entry) => entry.part === part));
  const theme = names.find(({ part, isTheme }) => isTheme && isWanted(part));
  if (theme) return { kind: 'theme', part: theme.part, source: sourceOf(theme.part) };
  const mergedOf = () => mergedPartsOf(designRoot, product).find(({ part }) => isWanted(part));
  const found = mergedOf();
  const merged = found && writeNamedPiece(product, found) ? mergedOf() : found;
  if (merged) {
    const pieces = merged.exports
      .filter(({ isDefault }) => !isDefault)
      .map((partExport) => importLineOf(merged, partExport));
    const source = sourceOf(merged.part);
    return pieces.length
      ? { kind: 'merged', part: merged.part, source, pieces }
      : { kind: 'board', part: merged.part, source };
  }
  const sdk = buildsOnSdk(designRoot, product) ? sdkExportsOf(designRoot) : [];
  const hits = sdk.filter(({ selector }) => selectorNamesOf(selector).includes(`et-${wanted}`));
  return hits.length
    ? { kind: 'sdk', hits }
    : { kind: 'missing', catalog: sdk.filter(({ isDirective }) => !isDirective) };
};

/**
 * @param {ReturnType<typeof lookupPart>} found
 * @param {string} name
 */
export const lookupLinesOf = (found, name) => {
  if (found.kind === 'merged')
    return [`${name}: merged ${found.part}${found.source}: ${found.pieces.join(' or ')}; do not sub-sketch it`];
  if (found.kind === 'board')
    return [
      `${name}: merged ${found.part}${found.source} as a board only, no piece to import: create --parent a sub-sketch for it; ` +
        'it starts from the merged part',
    ];
  if (found.kind === 'theme')
    return [
      `${name}: merged theme part ${found.part}${found.source}: its tokens reach every cell; do not sub-sketch it; ` +
        `change it with edit --part ${found.part}`,
    ];
  if (found.kind === 'sdk')
    return found.hits.map(({ className, selector, inputs, purpose }) => {
      const origin = className
        ? `import { ${className} } from '@ethlete/components'; selector ${selector}`
        : `selector ${selector}`;
      const inputsLine = inputs.length ? `; inputs ${inputs.join(', ')}` : '';
      const guidance = purpose
        ? `; purpose: ${purpose.replace(/([^.!?])$/u, '$1.')} Fits? Use it; else sketch the product's own part`
        : ": fits? use it; else sketch the product's own part";
      return `${name}: sdk, in @ethlete/components: ${origin}${inputsLine}${guidance}`;
    });
  if (found.catalog.length)
    return [
      `${name}: missing: no SDK name match. Review @ethlete/components:`,
      ...found.catalog.map(({ selector, purpose }) => `  ${selector}${purpose ? `: ${purpose}` : ''}`),
    ];
  return [`${name}: missing: create --parent a sub-sketch for it`];
};

/** @param {[string, ReturnType<typeof lookupPart>][]} looked */
export const lookupNextLineOf = (looked) => {
  const subSketched = looked.filter(([, found]) => found.kind === 'board' || found.kind === 'missing');
  const others = subSketched.length < looked.length ? '; import or use the others' : '';
  const catalog = looked.some(([, found]) => found.kind === 'missing' && found.catalog.length);
  const chooseSdk = catalog ? 'use an SDK component that fits, or ' : '';

  return subSketched.length
    ? `Next: ${chooseSdk}create --parent a sub-sketch for ${subSketched.map(([name]) => name).join(', ')}${others}.`
    : 'Next: import or use each of them; no sub-sketch needed.';
};
