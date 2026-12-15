import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { changedFixedValuesOf } from '../../server/first-part-foundations.mts';
import { mergedNamesOf, openEditSketchOf } from '../../server/merged-parts.mts';
import { productScaleVarsOf, scaleVarsOfPart } from '../../server/product-theme.mts';
import { DIRECTION_ENTRY } from '../../server/sketch-store.mts';
import { readJson, sketchDirOf, subdirectories, writeFileMaking, writePartNote } from '../../server/sketch-actions.mts';
import { editPart } from './change.mjs';
import { openSketchesOf } from './shared.mjs';

/** @typedef {import('./shared.mjs').WorkOptions} WorkOptions */
/** @typedef {import('./shared.mjs').WorkEntry} WorkEntry */

/**
 * The merged spacing, radius and typography foundations that an open part sketch redefines, each with the values its
 * picked direction declares; a sketch nobody picked yet changes nothing, and a direction neither picked nor edited since
 * the foundation was last merged only has the old value left over and changes nothing either.
 * @param {string} designRoot
 * @param {string} product
 */
export function changedFoundationsOf(designRoot, product) {
  const productScale = productScaleVarsOf(designRoot, product);
  const mergedAt = new Map(mergedNamesOf(designRoot, product).map(({ part, mergedAt: at }) => [part, at]));
  /** @type {Map<string, Map<string, { from: string; value: string; fixed: string }>>} */
  const byFoundation = new Map();

  for (const { sketch, target } of openSketchesOf(designRoot, product)) {
    if (target.startsWith('foundations/')) continue;
    const sketchDir = sketchDirOf(designRoot, product, sketch);
    const direction = readJson(join(sketchDir, 'sketch.json')).direction;
    const picked = direction?.variant;
    if (!picked) continue;
    const entry = join(sketchDir, picked, DIRECTION_ENTRY);
    const scale = scaleVarsOfPart(entry);
    const drawnAt = Math.max(
      Date.parse(direction.decidedAt ?? '') || 0,
      existsSync(entry) ? statSync(entry).mtimeMs : 0,
    );
    const css = Object.entries(scale).map(([name, value]) => `${name}: ${value};`);
    for (const { name, value, fixed, foundation } of changedFixedValuesOf(css, productScale)) {
      if (drawnAt < (Date.parse(mergedAt.get(foundation) ?? '') || 0)) continue;
      const names = byFoundation.get(foundation) ?? new Map();
      if (!names.has(name)) names.set(name, { from: `${sketch}/${picked}`, value, fixed });
      byFoundation.set(foundation, names);
    }
  }

  return [...byFoundation].map(([foundation, names]) => ({
    foundation,
    values: [...names].map(([name, change]) => ({ name, ...change })),
  }));
}

/**
 * Opens a change sketch of each fixed foundation an open part sketch wants other values for, with the values as its
 * note; a foundation that already has an open change is left alone.
 * @param {WorkOptions} options
 * @returns {Promise<WorkEntry[]>}
 */
export async function foundationChangeEditsOf({ designRoot, product: only }) {
  /** @type {WorkEntry[]} */
  const work = [];

  for (const product of only ? [only] : subdirectories(designRoot))
    for (const { foundation, values } of changedFoundationsOf(designRoot, product)) {
      if (openEditSketchOf(designRoot, product, foundation)) continue;
      const wanted = values.map(({ name, value, fixed, from }) => `${name} ${fixed} -> ${value} (${from})`).join(', ');
      const text =
        `Ein Teil braucht andere feste Werte: ${wanted}. Zeige für jeden Verwender der Grundlage Vorher/Nachher; ` +
        'die Teile nutzen die Werte nur über var().';
      const result = writePartNote({
        designRoot,
        product,
        part: foundation,
        text,
        write: writeFileMaking,
        by: 'studio',
      });
      if (!result.ok) throw new Error(result.reason);
      await editPart({ designRoot, product, part: foundation });
      work.push({
        detail:
          `An open sketch of ${product} declares other values than the merged ${foundation} (${wanted}). The values ` +
          `are fixed, so the change sketch of ${foundation} is open now: apply them in direction a, and keep the ` +
          'part on var().',
      });
    }

  return work;
}
