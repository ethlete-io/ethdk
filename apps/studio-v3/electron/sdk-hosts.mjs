import { createCssSelectorFromNode, CssSelector, SelectorMatcher } from '@angular/compiler';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SDK_LIB = fileURLToPath(new URL('../../../libs/components/src/lib', import.meta.url));

/** @import { ASTWithSource, TmplAstTemplate } from '@angular/compiler' */

const SDK_LIST = fileURLToPath(new URL('./sdk-input-list.json', import.meta.url));

/** @typedef {{ name: string; selector: string; inputs: Record<string, { type?: string }> }} SdkClass */

/** @type {SdkClass[] | null} */
let listed = null;

/** The public SDK components and directives with a selector, from the generated list. @returns {SdkClass[]} */
export const sdkClasses = () => {
  if (listed) return listed;
  /** @type {{ parts: Record<string, { classes: Record<string, { selector?: string; inputs: SdkClass['inputs'] }> }> }} */
  const { parts } = JSON.parse(readFileSync(SDK_LIST, 'utf8'));
  listed = Object.values(parts).flatMap(({ classes }) =>
    Object.entries(classes).flatMap(([name, { selector, inputs }]) => (selector ? [{ name, selector, inputs }] : [])),
  );

  return listed;
};

/** @type {SelectorMatcher<string> | null} */
let registry = null;

/** @param {string} at @returns {string[]} */
const sourceFilesOf = (at) =>
  readdirSync(at).flatMap((name) => {
    const path = join(at, name);
    if (statSync(path).isDirectory()) return sourceFilesOf(path);

    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });

/** The SDK selectors of `@ethlete/components`, each answering with the `*_IMPORTS` group that exports it, or with its own class name when no group does. */
export const sdkMatcher = () => {
  if (registry) return registry;
  const files = sourceFilesOf(SDK_LIB);
  const selectorOf = new Map();
  for (const file of files) {
    for (const match of readFileSync(file, 'utf8').matchAll(/selector:\s*'([^']+)'[\s\S]*?export class (\w+)/gu)) {
      selectorOf.set(match[2], match[1]);
    }
  }
  /** @type {SelectorMatcher<string>} */
  const matcher = new SelectorMatcher();
  const grouped = new Set();
  for (const file of files.filter((path) => path.endsWith('.imports.ts'))) {
    for (const match of readFileSync(file, 'utf8').matchAll(/export const (\w+_IMPORTS) = \[([^\]]*)\]/gu)) {
      for (const member of (match[2] ?? '').split(',').map((name) => name.trim())) {
        const css = selectorOf.get(member);
        if (!css) continue;
        grouped.add(member);
        matcher.addSelectables(CssSelector.parse(css), match[1]);
      }
    }
  }
  for (const { name, selector } of sdkClasses().filter((listed) => !grouped.has(listed.name))) {
    matcher.addSelectables(CssSelector.parse(selector), name);
  }
  registry = matcher;

  return matcher;
};

/** Whether an element or template node of a parsed template is the host of an SDK component or directive. @param {Parameters<typeof createCssSelectorFromNode>[0]} node */
export function isSdkHost(node) {
  let hit = false;
  sdkMatcher().match(createCssSelectorFromNode(node), () => {
    hit = true;
  });

  return hit;
}

/** @type {SelectorMatcher<SdkClass> | null} */
let classRegistry = null;

/** What the generated list knows of an SDK host: the `name` it is written with (its tag, else its attribute) and its `inputs`; `null` for any other node. @param {Parameters<typeof createCssSelectorFromNode>[0]} node */
export function sdkHostOf(node) {
  if (!classRegistry) {
    classRegistry = new SelectorMatcher();
    for (const sdkClass of sdkClasses()) classRegistry.addSelectables(CssSelector.parse(sdkClass.selector), sdkClass);
  }
  /** @type {string[]} */
  const tags = [];
  /** @type {string[]} */
  const attributes = [];
  /** @type {Set<string>} */
  const inputs = new Set();
  classRegistry.match(createCssSelectorFromNode(node), (selector, sdkClass) => {
    if (selector.element?.includes('-') && selector.element !== 'ng-template') tags.push(selector.element);
    else if (selector.attrs[0]) attributes.push(selector.attrs[0]);
    for (const name of Object.keys(sdkClass.inputs)) inputs.add(name);
  });
  const name = tags[0] ?? attributes.find((attribute) => attribute.startsWith('et-')) ?? attributes[0];

  return name ? { name, inputs: [...inputs] } : null;
}

/** @typedef {{ name: string; input: string; items: Set<string> }} SdkRowTemplate */

/** @type {SelectorMatcher<SdkRowTemplate> | null} */
let rowRegistry = null;

/** The names under which the template of the SDK class `name` hands out one row: `$implicit` and every key of its context with the same type. @param {string} name @param {string[]} sources */
const rowKeysOf = (name, sources) => {
  const source = sources.find((text) => new RegExp(`export class ${name}\\b`, 'u').test(text)) ?? '';
  const context = /\b_context is (\w+)/u.exec(source.slice(source.indexOf(`export class ${name}`)))?.[1];
  const declaration = new RegExp(`export type ${context}\\b[^{]*\\{([\\s\\S]*?)\\n\\};`, 'u').exec(source)?.[1] ?? '';
  const keys = [...declaration.matchAll(/^ {2}([\w$]+): ([^;]+);/gmu)];
  const row = keys.find(([, key]) => key === '$implicit')?.[2];

  return new Set(['', '$implicit', ...keys.flatMap(([, key, type]) => (key && type === row ? [key] : []))]);
};

/** The SDK directives on an `ng-template` that take an array of rows, each with that `input` and the `items` its `let-` reads a row by. */
export const sdkRowTemplates = () => {
  const found = sdkClasses().flatMap(({ name, selector, inputs }) => {
    const input = Object.keys(inputs).find((key) => /^(?:readonly )?\w+\[\]$/u.test(inputs[key]?.type ?? ''));

    return selector.startsWith('ng-template') && input ? [{ name, selector, input }] : [];
  });
  const sources = sourceFilesOf(SDK_LIB).map((file) => readFileSync(file, 'utf8'));

  return found.map((one) => ({ ...one, items: rowKeysOf(one.name, sources) }));
};

/** @param {Parameters<typeof createCssSelectorFromNode>[0]} node @returns {SdkRowTemplate | null} */
export function sdkRowTemplateOf(node) {
  if (!rowRegistry) {
    rowRegistry = new SelectorMatcher();
    for (const one of sdkRowTemplates()) rowRegistry.addSelectables(CssSelector.parse(one.selector), one);
  }
  /** @type {SdkRowTemplate | null} */
  let found = null;
  rowRegistry.match(createCssSelectorFromNode(node), (_, one) => {
    found = one;
  });

  return found;
}

/** The rows an SDK template gives out one by one: the bound expression and the names of the `let-`s that hold a row; `null` for any other template. @param {TmplAstTemplate} template */
export function sdkRowsOf(template) {
  const known = sdkRowTemplateOf(template);
  if (!known) return null;
  const bound = [...template.inputs, ...template.templateAttrs].find(({ name }) => name === known.input);
  if (!bound || typeof bound.value === 'string') return null;

  return {
    rows: /** @type {ASTWithSource} */ (bound.value),
    items: template.variables.filter(({ value }) => known.items.has(value)).map(({ name }) => name),
  };
}
