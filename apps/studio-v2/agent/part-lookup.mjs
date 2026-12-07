import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { mergedPartsOf } from '../server/merged-parts.mts';

const SELECTOR = /\bselector\s*:\s*(['"`])([^'"`]+)\1/gu;
const SDK_TAG = /\bet-[a-z0-9]+(?:-[a-z0-9]+)*/gu;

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

/** @type {Map<string, Map<string, string>>} */
const sdkSelectorsByProject = new Map();

/** The `et-` selectors of the project's installed @ethlete/components: name without the prefix to selector. */
const sdkSelectorsOf = (/** @type {string} */ designRoot) => {
  const cached = sdkSelectorsByProject.get(designRoot);
  if (cached) return cached;
  const selectors = new Map();
  const dir = sdkFesmDirOf(designRoot);
  for (const file of dir ? readdirSync(dir).filter((entry) => entry.endsWith('.mjs')) : [])
    for (const [, , selector = ''] of readFileSync(join(dir ?? '', file), 'utf8').matchAll(SELECTOR))
      for (const [tag] of selector.matchAll(SDK_TAG)) {
        const name = tag.slice('et-'.length);
        if (!selectors.has(name)) selectors.set(name, selector);
      }
  sdkSelectorsByProject.set(designRoot, selectors);
  return selectors;
};

/** @param {string} designRoot */
export const hasSdkComponents = (designRoot) => sdkFesmDirOf(designRoot) !== null;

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
  const selector = sdkSelectorsOf(designRoot).get(wanted);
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
