import { createCssSelectorFromNode, CssSelector, SelectorMatcher } from '@angular/compiler';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SDK_LIB = fileURLToPath(new URL('../../../libs/components/src/lib', import.meta.url));

/** @type {SelectorMatcher<string> | null} */
let registry = null;

/** @param {string} at @returns {string[]} */
const sourceFilesOf = (at) =>
  readdirSync(at).flatMap((name) => {
    const path = join(at, name);
    if (statSync(path).isDirectory()) return sourceFilesOf(path);

    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });

/** The SDK selectors of `@ethlete/components`, each answering with the `*_IMPORTS` group that exports it. */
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
  for (const file of files.filter((path) => path.endsWith('.imports.ts'))) {
    for (const match of readFileSync(file, 'utf8').matchAll(/export const (\w+_IMPORTS) = \[([^\]]*)\]/gu)) {
      for (const member of (match[2] ?? '').split(',').map((name) => name.trim())) {
        const css = selectorOf.get(member);
        if (css) matcher.addSelectables(CssSelector.parse(css), match[1]);
      }
    }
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
