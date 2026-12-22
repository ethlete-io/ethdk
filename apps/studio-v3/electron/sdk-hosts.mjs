import { createCssSelectorFromNode, CssSelector, SelectorMatcher } from '@angular/compiler';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SDK_LIB = fileURLToPath(new URL('../../../libs/components/src/lib', import.meta.url));

const SDK_LIST = fileURLToPath(new URL('./sdk-input-list.json', import.meta.url));

/** @typedef {{ name: string; selector: string; inputs: Record<string, unknown> }} SdkClass */

/** @type {SdkClass[] | null} */
let listed = null;

/** The public SDK components and directives with a selector, from the generated list. @returns {SdkClass[]} */
export const sdkClasses = () => {
  if (listed) return listed;
  /** @type {{ parts: Record<string, { classes: Record<string, { selector?: string; inputs: Record<string, unknown> }> }> }} */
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
