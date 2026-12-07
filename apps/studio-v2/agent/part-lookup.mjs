import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergedPartsOf } from '../server/merged-parts.mts';

const componentsRoot = fileURLToPath(new URL('../../../libs/components/src/lib/', import.meta.url));
const SELECTOR = /\bselector\s*:\s*(['"`])([^'"`]+)\1/gu;
const SDK_TAG = /\bet-[a-z0-9]+(?:-[a-z0-9]+)*/gu;
const NOT_SOURCE = /\.(spec|stories|design|test)\.ts$|\.d\.ts$/u;

/** @param {string} dir @returns {string[]} */
const sourceFilesOf = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'stories' ? [] : sourceFilesOf(path);
    return entry.name.endsWith('.ts') && !NOT_SOURCE.test(entry.name) ? [path] : [];
  });

/** @type {Map<string, string> | undefined} */
let sdkSelectors;

/** The `et-` selectors of @ethlete/components, read from its sources: name without the prefix to selector. */
const sdkSelectorsOf = () => {
  if (sdkSelectors) return sdkSelectors;
  sdkSelectors = new Map();
  if (!existsSync(componentsRoot)) return sdkSelectors;
  for (const file of sourceFilesOf(componentsRoot))
    for (const [, , selector = ''] of readFileSync(file, 'utf8').matchAll(SELECTOR))
      for (const [tag] of selector.matchAll(SDK_TAG)) {
        const name = tag.slice('et-'.length);
        if (!sdkSelectors.has(name)) sdkSelectors.set(name, selector);
      }
  return sdkSelectors;
};

/** @param {string} name */
export const partNameOf = (name) => name.trim().toLowerCase().replace(/^et-/u, '').replace(/_/gu, '-');

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} name
 * @returns {{ kind: 'merged'; part: string } | { kind: 'sdk'; selector: string } | { kind: 'missing' }}
 */
export const lookupPart = (designRoot, product, name) => {
  const wanted = partNameOf(name);
  const merged = mergedPartsOf(designRoot, product).find(({ part }) => part.split('/')[1] === wanted);
  if (merged) return { kind: 'merged', part: merged.part };
  const selector = sdkSelectorsOf().get(wanted);
  return selector ? { kind: 'sdk', selector } : { kind: 'missing' };
};

/**
 * @param {ReturnType<typeof lookupPart>} found
 * @param {string} name
 */
export const lookupLinesOf = (found, name) => {
  if (found.kind === 'merged')
    return [`${name}: merged ${found.part}: import it from '@design/${found.part}', do not sub-sketch it`];
  if (found.kind === 'sdk')
    return [`${name}: sdk, in @ethlete/components as ${found.selector}: use it, do not sub-sketch it`];
  return [`${name}: missing: create --parent a sub-sketch for it`];
};
