import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { importLineOf, mergedNamesOf, mergedPartsOf } from '../server/merged-parts.mts';
import { writeNamedPiece } from '../server/named-piece.mts';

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
 * @returns {{ kind: 'merged'; part: string; source: string; pieces: string[] } | { kind: 'board'; part: string; source: string } | { kind: 'theme'; part: string; source: string } | { kind: 'sdk'; selector: string } | { kind: 'missing' }}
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
  const selector = sdkSelectorsOf(designRoot).get(wanted);
  return selector ? { kind: 'sdk', selector } : { kind: 'missing' };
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
    return [`${name}: sdk, in @ethlete/components as ${found.selector}: use it, do not sub-sketch it`];
  return [`${name}: missing: create --parent a sub-sketch for it`];
};

/** @param {[string, ReturnType<typeof lookupPart>][]} looked */
export const lookupNextLineOf = (looked) => {
  const subSketched = looked.filter(([, found]) => found.kind === 'board' || found.kind === 'missing');
  const others = subSketched.length < looked.length ? '; import or use the others' : '';

  return subSketched.length
    ? `Next: create --parent a sub-sketch for ${subSketched.map(([name]) => name).join(', ')}${others}.`
    : 'Next: import or use each of them; no sub-sketch needed.';
};
