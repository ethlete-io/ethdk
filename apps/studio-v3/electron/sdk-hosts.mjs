import {
  createCssSelectorFromNode,
  CssSelector,
  SelectorMatcher,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstTemplate,
  TmplAstText,
} from '@angular/compiler';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SDK_LIB = fileURLToPath(new URL('../../../libs/components/src/lib', import.meta.url));

/** @import { ASTWithSource } from '@angular/compiler' */

const SDK_LIST = fileURLToPath(new URL('./sdk-input-list.json', import.meta.url));

export const SDK_PACKAGES = ['@ethlete/components', '@ethlete/core'];

/** @typedef {{ name: string; from: string; selector: string; part: string; holdsContent: boolean; hasLook: boolean; slots: string[]; staticAttributes: string[]; inputs: Record<string, { type?: string; values?: string[]; open?: boolean; default?: unknown; unset?: boolean; theme?: 'color'; movesColour?: boolean; creationOnly?: boolean }> }} SdkClass */

/** @type {SdkClass[] | null} */
let listed = null;

/** The public SDK components and directives with a selector, from the generated list. @returns {SdkClass[]} */
export const sdkClasses = () => {
  if (listed) return listed;
  /** @type {{ parts: Record<string, { classes: Record<string, { from?: string; selector?: string; holdsContent?: boolean; hasLook?: boolean; slots?: string[]; staticAttributes?: string[]; inputs: SdkClass['inputs'] }> }> }} */
  const { parts } = JSON.parse(readFileSync(SDK_LIST, 'utf8'));
  listed = Object.entries(parts).flatMap(([part, { classes }]) =>
    Object.entries(classes).flatMap(
      ([name, { from = '@ethlete/components', selector, holdsContent = false, hasLook = false, ...own }]) =>
        selector
          ? [{ name, from, selector, part, holdsContent, hasLook, slots: [], staticAttributes: [], ...own }]
          : [],
    ),
  );

  return listed;
};

/** @typedef {{ key: string; kind: 'theme' | 'flag' | 'text' } | { key: string; kind: 'state'; choices: string[] } | { key: string; kind: 'value'; valueType?: 'number' }} SdkInputField */

const FIELD_ORDER = ['state', 'theme', 'flag', 'value', 'text'];

/** @type {Record<string, { kind: 'flag' | 'text' } | { kind: 'value'; valueType?: 'number' }>} */
const FIELD_OF_TYPE = {
  boolean: { kind: 'flag' },
  number: { kind: 'value', valueType: 'number' },
  'string | number': { kind: 'value' },
  string: { kind: 'text' },
};

/** @param {string} key @param {SdkClass['inputs'][string]} input @returns {SdkInputField[]} */
const inputFieldOf = (key, { type = '', values, open, theme, creationOnly }) => {
  if (creationOnly || /^aria|Aria/u.test(key)) return [];
  if (theme) return [{ key, kind: 'theme' }];
  if (values) return open ? [] : [{ key, kind: 'state', choices: values }];
  const field = Object.hasOwn(FIELD_OF_TYPE, type) ? FIELD_OF_TYPE[type] : null;

  return field ? [{ key, ...field }] : [];
};

/** The inputs of the SDK component `kind` a field can hold, by what the SDK declares. @param {string} kind @returns {SdkInputField[]} */
export const sdkInputFieldsOf = (kind) =>
  Object.entries(sdkClasses().find(({ name }) => name === kind)?.inputs ?? {})
    .flatMap(([key, input]) => inputFieldOf(key, input))
    .sort((a, b) => FIELD_ORDER.indexOf(a.kind) - FIELD_ORDER.indexOf(b.kind));

/** @type {SelectorMatcher<SdkClass> | null} */
let registry = null;

/** @param {string} at @returns {string[]} */
const sourceFilesOf = (at) =>
  readdirSync(at).flatMap((name) => {
    const path = join(at, name);
    if (statSync(path).isDirectory()) return sourceFilesOf(path);

    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });

/** The selectors of every public SDK component and directive, each answering with its class. */
export const sdkMatcher = () => {
  if (registry) return registry;
  registry = new SelectorMatcher();
  for (const sdkClass of sdkClasses()) registry.addSelectables(CssSelector.parse(sdkClass.selector), sdkClass);

  return registry;
};

/** @typedef {{ name: string; folder: string; members: string[] }} SdkGroup */

/** @type {{ groups: SdkGroup[]; folderOf: Map<string, string>; fileOf: Map<string, string> } | null} */
let importSources = null;

const sdkSources = () => {
  if (importSources) return importSources;
  /** @type {SdkGroup[]} */
  const groups = [];
  /** @type {Map<string, string>} */
  const folderOf = new Map();
  /** @type {Map<string, string>} */
  const fileOf = new Map();
  for (const file of sourceFilesOf(SDK_LIB)) {
    const text = readFileSync(file, 'utf8');
    const folder = join(dirname(file), sep);
    for (const [, name = ''] of text.matchAll(/^export class (\w+)/gmu)) {
      folderOf.set(name, folder);
      fileOf.set(name, file);
    }
    if (!file.endsWith('.imports.ts')) continue;
    for (const [, name = '', list = ''] of text.matchAll(/export const (\w+_IMPORTS) = \[([^\]]*)\]/gu)) {
      groups.push({ name, folder, members: list.split(',').map((member) => member.trim()) });
    }
  }
  importSources = { groups, folderOf, fileOf };

  return importSources;
};

/** The source file of the SDK class `name`; undefined for one the SDK's components do not declare. @param {string} name */
export const sdkClassFileOf = (name) => sdkSources().fileOf.get(name);

/** What a component imports to use the SDK classes `names`: the smallest `*_IMPORTS` group of each class's own SDK folder, or the class itself when that folder has none; a class another chosen group already brings adds nothing. @param {Iterable<string>} names */
export const sdkImportsOf = (names) => {
  const { groups, folderOf } = sdkSources();
  /** @type {Map<string, Set<string>>} */
  const needed = new Map();
  for (const name of names) {
    const [own] = groups
      .filter(({ folder, members }) => members.includes(name) && folderOf.get(name)?.startsWith(folder))
      .sort((a, b) => a.members.length - b.members.length);
    const key = own?.name ?? name;
    needed.set(key, (needed.get(key) ?? new Set()).add(name));
  }
  for (const [key, members] of [...needed].sort(([, a], [, b]) => a.size - b.size)) {
    const others = groups.filter(({ name }) => name !== key && needed.has(name));
    if ([...members].every((member) => others.some((group) => group.members.includes(member)))) needed.delete(key);
  }

  return [...needed.keys()].sort();
};

/** The import statements of the SDK `names` (see `sdkImportsOf`) a template uses, one per package, its names passed through `writtenOf`. @param {string[]} names @param {(from: string, names: string[]) => string[]} [writtenOf] */
export const sdkImportStatementsOf = (names, writtenOf = (_, own) => own) => {
  const core = new Set(sdkClasses().flatMap((one) => (one.from === '@ethlete/core' ? [one.name] : [])));

  return SDK_PACKAGES.flatMap((from) => {
    const all = writtenOf(
      from,
      names.filter((name) => core.has(name) === (from === '@ethlete/core')),
    );

    return all.length ? [`import { ${all.join(', ')} } from '${from}';`] : [];
  });
};

/** @param {Parameters<typeof createCssSelectorFromNode>[0]} node */
export function sdkPartsOn(node) {
  const matched = new Set();
  sdkMatcher().match(createCssSelectorFromNode(node), (_, sdkClass) => matched.add(sdkClass));
  const parts = [];
  for (const { name: kind, from, part: id } of matched) {
    if (from !== '@ethlete/components' || !kind.endsWith('Component')) continue;
    const words = id.slice(id.lastIndexOf('/') + 1).replaceAll('-', ' ');
    const name = words.charAt(0).toUpperCase() + words.slice(1);
    parts.push({ id, name, kind });
  }

  return { parts, inputs: parts.length ? inputsOf(matched) : new Map() };
}

/** All SDK classes on an element or template node, directives too. @param {Parameters<typeof createCssSelectorFromNode>[0]} node */
export function sdkClassesOn(node) {
  /** @type {Set<SdkClass>} */
  const classes = new Set();
  sdkMatcher().match(createCssSelectorFromNode(node), (_, sdkClass) => classes.add(sdkClass));

  return classes;
}

/** The parts of all SDK classes on an element or template node, directives too. @param {Parameters<typeof createCssSelectorFromNode>[0]} node */
export function sdkPartIdsOn(node) {
  return new Set([...sdkClassesOn(node)].map(({ part }) => part));
}

/** @type {SelectorMatcher<SdkClass> | null} */
let drawnMatcher = null;

/** The parts of the SDK components, and of the directives with a look, on an element of a document, which holds its attribute names in lower case. @param {{ tag: string; attributes: string[] }} element */
export const sdkPartIdsDrawnOn = ({ tag, attributes }) => {
  if (!drawnMatcher) {
    drawnMatcher = new SelectorMatcher();
    for (const sdkClass of sdkClasses())
      if (sdkClass.hasLook || sdkClass.name.endsWith('Component'))
        drawnMatcher.addSelectables(CssSelector.parse(sdkClass.selector.toLowerCase()), sdkClass);
  }
  const element = new CssSelector();
  element.setElement(tag);
  for (const name of attributes) element.addAttribute(name, '');
  /** @type {Set<string>} */
  const parts = new Set();
  drawnMatcher.match(element, (_, { part }) => parts.add(part));

  return [...parts];
};

/** @param {Iterable<SdkClass>} classes */
const inputsOf = (classes) => {
  /** @type {Map<string, SdkClass['inputs'][string][]>} */
  const inputs = new Map();
  for (const sdkClass of classes) {
    for (const [name, input] of Object.entries(sdkClass.inputs)) {
      const known = inputs.get(name) ?? [];
      known.push(input);
      inputs.set(name, known);
    }
  }

  return inputs;
};

const ICON_SLOT = '[etIcon]';

/** The direct children of a node as content projection sees them: control flow blocks and structural templates opened. @param {any[]} nodes @returns {any[]} */
const projectedOf = (nodes) =>
  nodes.flatMap((node) => {
    if (node instanceof TmplAstElement || node instanceof TmplAstText || node instanceof TmplAstBoundText)
      return [node];
    if (node instanceof TmplAstTemplate && node.tagName === 'ng-template') return [];

    return projectedOf(node.branches ?? node.groups ?? node.cases ?? node.children ?? []);
  });

/** The product icon of an SDK host that stands in its icon slot, with what the host needs to keep it where it is written; `null` for a host without such a slot or icon. An icon behind the content moves only into a part that can place it at the end, and a second icon stays. @param {TmplAstElement} element */
export function sdkIconOf(element) {
  const classes = [...sdkClassesOn(element)];
  if (!classes.some(({ slots }) => slots.includes(ICON_SLOT))) return null;
  const children = projectedOf(element.children);
  const at = children.findIndex((child) => child instanceof TmplAstElement && child.name === 'studio-icon');
  const icon = children[at];
  if (!icon || icon.attributes.some((/** @type {{ name: string }} */ { name }) => name === 'ngProjectAs')) return null;
  const isTrailing =
    classes.some(({ slots }) => slots.includes('*')) &&
    children.slice(0, at).some((child) => !(child instanceof TmplAstText) || child.value.trim());
  if (!isTrailing) return { icon, slot: ICON_SLOT, hostAttribute: null };
  if (!classes.some(({ inputs }) => inputs['iconAlignment']?.values?.includes('end'))) return null;
  const isSet = [...element.attributes, ...element.inputs].some(({ name }) => name === 'iconAlignment');

  return { icon, slot: ICON_SLOT, hostAttribute: isSet ? null : 'iconAlignment="end"' };
}

/** Whether an element or template node of a parsed template is the host of an SDK component or directive. @param {Parameters<typeof createCssSelectorFromNode>[0]} node */
export function isSdkHost(node) {
  let hit = false;
  sdkMatcher().match(createCssSelectorFromNode(node), () => {
    hit = true;
  });

  return hit;
}

/** Whether an SDK component or directive on this node needs its content in the same template, so that no other component can take it over. @param {Parameters<typeof createCssSelectorFromNode>[0]} node */
export function sdkHoldsContent(node) {
  let holds = false;
  sdkMatcher().match(createCssSelectorFromNode(node), (_, sdkClass) => {
    holds ||= sdkClass.holdsContent;
  });

  return holds;
}

/** Whether the SDK's own css styles this node, so that a rule of the page that names no element (`*`) stays off it. A directive that brings only behaviour or a theme leaves the element to the page. @param {Parameters<typeof createCssSelectorFromNode>[0]} node */
export function sdkStyles(node) {
  let styles = false;
  sdkMatcher().match(createCssSelectorFromNode(node), (_, sdkClass) => {
    styles ||= sdkClass.hasLook;
  });

  return styles;
}

/** The `defaults` value of an input that holds `undefined` where no place gives it. */
export const UNSET = Symbol('unset');

/** What the generated list knows of an SDK host: the `name` it is written with (its tag, else its attribute), its `inputs`, the `values` of each input that takes no others, the `defaults` of all inputs, `undefined` where the list has none, and the `staticAttributes` it reads; `null` for any other node. @param {Parameters<typeof createCssSelectorFromNode>[0]} node */
export function sdkHostOf(node) {
  /** @type {string[]} */
  const tags = [];
  /** @type {string[]} */
  const attributes = [];
  const matched = new Set();
  sdkMatcher().match(createCssSelectorFromNode(node), (selector, sdkClass) => {
    if (selector.element?.includes('-') && selector.element !== 'ng-template') tags.push(selector.element);
    else if (selector.attrs[0]) attributes.push(selector.attrs[0]);
    matched.add(sdkClass);
  });
  const inputs = inputsOf(matched);
  const name = tags[0] ?? attributes.find((attribute) => attribute.startsWith('et-')) ?? attributes[0];

  const values = new Map(
    [...inputs].flatMap(([input, all]) =>
      all.every((one) => one.values && !one.open)
        ? [[input, [...new Set(all.flatMap((one) => one.values ?? []))]]]
        : [],
    ),
  );

  const defaults = new Map(
    [...inputs].map(([input, all]) => {
      const [first, ...others] = all.map((one) => (one.unset ? UNSET : one.default));
      const isPlain = first !== '[]' && first !== '{}' && others.every((other) => other === first);

      return [input, isPlain ? first : undefined];
    }),
  );

  const staticAttributes = new Set([...matched].flatMap((one) => one.staticAttributes));

  return name ? { name, inputs: [...inputs.keys()], values, defaults, staticAttributes } : null;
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
