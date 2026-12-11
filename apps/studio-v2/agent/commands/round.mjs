import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  directionKeysOf,
  lastRoundOf,
  mergedDirectionOf,
  notesDirOf,
  openChildrenOf,
  openNotesOf,
  sketchFoldersOf,
  readJson,
  sketchDirOf,
  startRound,
  subdirectories,
  writeFileMaking,
} from '../../server/sketch-actions.mts';
import { importLineOf, mergedNamesOf } from '../../server/merged-parts.mts';
import { DESTINATION_USAGE, destinationTextOf, parseDestination } from '../../server/drawing-destination.mts';
import { readDrawingSort, sortDrawing, subPartsOf } from '../../server/drawing-sort.mts';
import { newCaseHomeOf, pageDrawingsOf, switchesOfSource } from '../../server/page-drawings.mts';
import { DIRECTION_ENTRY } from '../../server/sketch-store.mts';
import { piecedPartsOf } from './change.mjs';
import {
  addressedCommandOf,
  agentCommand,
  changeContainerTextOf,
  describeThenOf,
  keptPieceLineOf,
  oldLayoutReasonOf,
  openSketchesOf,
  readyStepOf,
  replaceOldLayoutCommandOf,
  writeJson,
} from './shared.mjs';
import { oldLayoutTextOf } from './work.mjs';

/** @import { AddressedOptions, SketchJson, SortOptions, WorkEntry, WorkOptions } from './shared.mjs' */

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} sketch
 */
export function requireSketch(designRoot, product, sketch) {
  if (existsSync(join(sketchDirOf(designRoot, product, sketch), 'sketch.json'))) return;
  const open = openSketchesOf(designRoot, product).map((entry) => entry.sketch);
  throw new Error(`No sketch ${product}/${sketch}. Sketches of ${product}: ${open.join(', ') || 'none'}.`);
}

/** @param {{ designRoot: string; product: string; sketch: string; reason: string }} options */
function roundRefusalNextOf({ designRoot, product, sketch, reason }) {
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const json = /** @type {SketchJson} */ (readJson(join(sketchDir, 'sketch.json')));
  const round = lastRoundOf(json);
  if (json.roundRequest)
    return `Next: finish round ${round} first: fill its directions; ${describeThenOf(product, sketch, addressedCommandOf(product, sketch, round))}.`;
  if (reason.includes('Richtung gibt es nicht'))
    return `Directions of ${product}/${sketch}: ${directionKeysOf(sketchDir, json).join(', ')}. Next: pass --from with them.`;
  if (reason.includes('Breite'))
    return `Next: the user picks a direction for each width in Studio; run wait --product ${product} until then.`;
  if (reason.includes('Notiz')) return 'Next: pass --note "<what the user asked for>".';
  return '';
}

/** @param {{ designRoot: string; product: string; sketch: string; from?: string; note?: string; directions?: boolean }} options */
export function requestRound({ designRoot, product, sketch, from, note, directions }) {
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const oldReason = oldLayoutReasonOf(sketchDir);
  if (oldReason) {
    const { target = '' } = /** @type {SketchJson} */ (readJson(join(sketchDir, 'sketch.json')));
    throw new Error(
      `${oldLayoutTextOf(`${product}/${sketch}`, oldReason)}\nNext: run ${agentCommand} ` +
        `${replaceOldLayoutCommandOf(designRoot, product, target)}: it moves the old sketch to old-sketches/ and ` +
        `starts a sketch of ${target} the user sees in Studio, carrying the open notes.`,
    );
  }
  const result = startRound({
    designRoot,
    product,
    sketch,
    from: from?.split(',').filter(Boolean),
    note,
    directions,
    by: 'agent',
    write: writeFileMaking,
  });
  if (!result.ok)
    throw new Error(
      [result.reason, roundRefusalNextOf({ designRoot, product, sketch, reason: result.reason ?? '' })]
        .filter(Boolean)
        .join('\n'),
    );

  const json = /** @type {SketchJson} */ (readJson(join(sketchDirOf(designRoot, product, sketch), 'sketch.json')));
  const round = lastRoundOf(json);
  const added = Object.entries(json.variantInfo ?? {}).filter(([, info]) => info.round === round);
  const keep = json.parent ? keptPieceLineOf(sketchDir) : null;
  const containerText = changeContainerTextOf(json.change?.containers);
  console.log(`Round ${round}: ${added.map(([key, info]) => `${key} from ${info.from}`).join(', ')}`);
  for (const [key] of added) console.log(`Direction ${key} folder ${join(sketchDir, key)}`);
  if (containerText) console.log(containerText);
  console.log(
    `Next: fill the new directions; ${keep ? `${keep}; ` : ''}${describeThenOf(product, sketch, addressedCommandOf(product, sketch, round))}.`,
  );
}

/**
 * The step that asks to sort each old drawing of the page change `sketch` that has no destination yet; '' when the
 * sketch changes no page with drawings or every drawing is sorted. The sort never blocks ready.
 * @param {string} designRoot
 * @param {string} product
 * @param {string} sketch
 * @param {SketchJson} json
 */
export async function sortStepOf(designRoot, product, sketch, json) {
  const part = json.change?.part;
  if (!part?.startsWith('pages/')) return '';
  const listed = await pageDrawingsOf(designRoot, product, part);
  const sort = readDrawingSort(sketchDirOf(designRoot, product, sketch));
  const unsorted = (listed?.drawings ?? []).filter(({ id }) => !sort[id]);
  if (!unsorted.length) return '';
  return (
    `Sort the old drawings of ${product}/${sketch} (${part}): run ${agentCommand} sort --product ${product} ` +
    `--sketch ${sketch} --drawing <id> --to <${DESTINATION_USAGE}> for each, the sub-part or page switch that now ` +
    `draws it. Unsorted: ${unsorted.map(({ id, label }) => (label === id ? id : `${id} (${label})`)).join(', ')}.`
  );
}

/**
 * The `switches` export of the direction entry `entry`; null while it declares none or holds no plain literal yet.
 * @param {string} entry
 */
function declaredSwitchesOf(entry) {
  if (!existsSync(entry)) return null;
  try {
    return switchesOfSource(readFileSync(entry, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * The switch values page change `sketch` owns: each switch destination of its sort and the `switches` of the direction
 * being worked out.
 * @param {string} dir
 * @param {SketchJson} json
 * @param {import('../../server/drawing-sort.mts').DrawingSort} sort
 * @returns {Record<string, unknown[]>}
 */
function pageSwitchesOf(dir, json, sort) {
  /** @type {Record<string, unknown[]>} */
  const switches = {};
  const add = (/** @type {string} */ key, /** @type {unknown[]} */ values) => {
    const known = switches[key] ?? [];
    switches[key] = [...known, ...values.filter((value) => !known.some((other) => Object.is(other, value)))];
  };
  for (const destination of Object.values(sort))
    for (const entry of destination.kind === 'combination' ? destination.of : [destination])
      if (entry.kind === 'switch') add(entry.switch, [entry.value]);
  const entry = join(dir, json.direction?.variant ?? 'a', DIRECTION_ENTRY);
  for (const [key, values] of Object.entries(declaredSwitchesOf(entry) ?? {})) add(key, values);
  return switches;
}

/**
 * What the agent draws for the axes Studio fans a page change work-out out along: the user's pick, else the product
 * width. Empty for a change of no page.
 * @param {SketchJson} json
 */
export function pageAxesTextOf(json) {
  if (!json.change?.part.startsWith('pages/')) return '';
  const axes = [json.axes?.rows ?? '@width', json.axes?.columns].filter(Boolean);
  const names = axes.map((axis) =>
    axis === '@width' ? 'the product width' : axis === '@theme' ? 'the theme' : `the switch ${axis}`,
  );
  const draws = axes.map((axis) =>
    axis === '@width'
      ? 'one cell per product width, so draw the page for every width with container queries'
      : axis === '@theme'
        ? 'draw every value in every product theme'
        : `keep ${axis} in export const switches with every value it takes`,
  );
  return `Studio fans the page out along ${names.join(' and ')}: ${draws.join(', and ')}.`;
}

/**
 * Where a new case of page change `sketch` goes: a value of a page switch or a case of the sub-part that draws it,
 * never a second drawing of the page. Empty for a change of no page.
 * @param {string} designRoot
 * @param {string} product
 * @param {string} sketch
 * @param {SketchJson} json
 */
export async function newCaseHomeTextOf(designRoot, product, sketch, json) {
  const part = json.change?.part;
  if (!part?.startsWith('pages/')) return '';
  const dir = sketchDirOf(designRoot, product, sketch);
  const sort = readDrawingSort(dir);
  const switches = pageSwitchesOf(dir, json, sort);
  const listed = await pageDrawingsOf(designRoot, product, part);
  const subParts = subPartsOf(sort, listed?.drawings ?? []).map(({ part: subPart, switches: drawn }) => ({
    part: subPart,
    cases: Object.keys(drawn),
  }));
  const merged = new Set(mergedNamesOf(designRoot, product).map((entry) => entry.part));
  const caseKeys = [...new Set([...Object.keys(switches), ...subParts.flatMap(({ cases }) => cases)])];
  const homes = caseKeys.flatMap((caseKey) => {
    const home = newCaseHomeOf(switches, subParts, caseKey);
    if (home === 'page-switch')
      return [
        `${caseKey} is a page switch (${switches[caseKey]?.map((value) => JSON.stringify(value)).join(', ')}): add the value there`,
      ];
    if (home === 'none') return [];
    const subPart = home.slice('sub-part:'.length);
    return [
      `${caseKey} is drawn by the sub-part ${subPart}: add the case there with ` +
        (merged.has(subPart)
          ? `${agentCommand} edit --product ${product} --part ${subPart}`
          : `a note on its open sub-sketch`),
    ];
  });
  return (
    `A new case of ${part} is a switch value of the page when the page owns the state, else a case of the sub-part ` +
    `that draws it${homes.length ? ` (${homes.join('; ')})` : ''}. Never add a second drawing of the page for it.`
  );
}

/**
 * The switch values the page change `parent` sorted to sub-part `target`; null when the parent is no page change or
 * sorted no drawing with inputs to it.
 * @param {string} designRoot
 * @param {string} product
 * @param {string} parent
 * @param {string} target
 */
export async function subPartSwitchesOf(designRoot, product, parent, target) {
  const dir = sketchDirOf(designRoot, product, parent);
  const file = join(dir, 'sketch.json');
  const part = existsSync(file) ? /** @type {SketchJson} */ (readJson(file)).change?.part : undefined;
  if (!part?.startsWith('pages/')) return null;
  const sort = readDrawingSort(dir);
  if (!Object.keys(sort).length) return null;
  const listed = await pageDrawingsOf(designRoot, product, part);
  const found = subPartsOf(sort, listed?.drawings ?? []).find((subPart) => subPart.part === target);
  return found && Object.keys(found.switches).length ? found.switches : null;
}

/**
 * The leaves-first step of page change `sketch` once its drawings name sub-parts: a create --parent per sub-part
 * without an open or merged child, a wait while children are open, and the import step once every one is merged.
 * @param {string} designRoot
 * @param {string} product
 * @param {string} sketch
 * @param {SketchJson} json
 * @returns {{ creates: [string, WorkEntry][]; waits: string[]; merged: string[] } | null}
 */
export function subPartStepOf(designRoot, product, sketch, json) {
  const dir = sketchDirOf(designRoot, product, sketch);
  const parts = subPartsOf(readDrawingSort(dir)).map(({ part }) => part);
  if (!json.change?.part.startsWith('pages/') || !parts.length) return null;
  const waits = openChildrenOf(designRoot, product, sketch);
  const mergedParts = new Set(mergedNamesOf(designRoot, product).map(({ part }) => part));
  const openTargets = new Set(openSketchesOf(designRoot, product).map(({ target }) => target));
  const direction = mergedDirectionOf(dir, json);
  const label = `${product}/${sketch}`;
  /** @type {[string, WorkEntry][]} */
  const creates = parts
    .filter((part) => !mergedParts.has(part) && !openTargets.has(part))
    .map((part) => {
      const [layer = '', name = ''] = part.split('/');
      const next = `create --product ${product} --parent ${sketch} --layer ${layer} --name ${name}`;
      return [
        `sub-part ${label} ${part}${direction ? ` ${direction}` : ''}`,
        {
          next: direction ? next : undefined,
          detail: direction
            ? `Sub-part ${part} of ${label}: the sort sends drawings to it and it has no sketch. Run ${agentCommand} ` +
              `${next}: it starts as a copy of direction ${direction} (${join(dir, direction)}) with the switch values ` +
              'of its drawings. Sub-parts merge first, each alone, leaves first; the page waits for them.'
            : `Sub-part ${part} of ${label}: the sort sends drawings to it and it has no sketch. Create it with ` +
              `create --parent ${sketch} once the page change has one direction: the user picks one first.`,
        },
      ];
    });
  return { creates, waits, merged: parts.filter((part) => mergedParts.has(part)) };
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string[]} parts
 */
export function subPartImportsTextOf(designRoot, product, parts) {
  const imports = piecedPartsOf(designRoot, product)
    .filter(({ part }) => parts.includes(part))
    .flatMap((part) =>
      part.exports
        .filter(({ isDefault }) => !isDefault)
        .map((partExport) => `${part.part} ${partExport.name}: ${importLineOf(part, partExport)}`),
    );
  return (
    `Every sub-part of the sort is merged (${parts.join(', ')}): replace each inline drawing of one by an import of ` +
    `it, the page passes the switch values as inputs. Imports:${imports.map((line) => `\n  ${line}`).join('') || ' none'}`
  );
}

/** @param {WorkOptions} options */
export async function sortLinesOf({ designRoot, product }) {
  const steps = await Promise.all(
    (product ? [product] : subdirectories(designRoot)).flatMap((name) =>
      sketchFoldersOf(designRoot, name).map((sketch) =>
        sortStepOf(
          designRoot,
          name,
          sketch,
          readJson(join(sketchDirOf(designRoot, name, sketch), 'sketch.json')),
        ).catch(
          (/** @type {Error} */ error) => `The old drawings of ${name}/${sketch} cannot be listed: ${error.message}`,
        ),
      ),
    ),
  );
  return steps.filter(Boolean);
}

/** @param {SortOptions} options */
export async function sortDrawingCommand({ designRoot, product, sketch, drawing, to }) {
  if (!drawing) throw new Error('--drawing needs the id of an old drawing of the page.');
  if (to === undefined) throw new Error(`--to needs a destination: ${DESTINATION_USAGE}.`);
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const file = join(sketchDir, 'sketch.json');
  const part = existsSync(file) ? /** @type {SketchJson} */ (readJson(file)).change?.part : undefined;
  if (!part) throw new Error(`Sketch ${product}/${sketch} changes no merged part: sort works on a page change.`);
  const listed = await pageDrawingsOf(designRoot, product, part);
  if (!listed) throw new Error(`The merged ${part} has no drawings to sort.`);

  const destination = parseDestination(to);
  const sort = sortDrawing(sketchDir, listed.drawings, drawing, destination);
  const unsorted = listed.drawings.filter(({ id }) => !sort[id]).map(({ id }) => id);
  console.log(`Sorted ${product}/${sketch} ${drawing} → ${destinationTextOf(destination)}.`);
  console.log(unsorted.length ? `Still unsorted: ${unsorted.join(', ')}.` : `Every drawing of ${part} is sorted.`);
  console.log(
    unsorted.length
      ? 'Next: sort the next drawing.'
      : `Next: ${readyStepOf(sketchDir, readJson(file), product, sketch)}`,
  );
}

/** @param {AddressedOptions} options */
export function markAddressed({ designRoot, product, sketch, note, round }) {
  if ((note === undefined) === (round === undefined)) throw new Error('Provide exactly one of --note or --round.');

  const label = `${product}/${sketch}`;
  const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  if (!existsSync(file)) throw new Error(`Sketch ${label} does not exist.`);

  const json = /** @type {SketchJson} */ (readJson(file));
  const { roundRequest } = json;
  if (round !== undefined && (!roundRequest || lastRoundOf(json) !== round)) {
    throw new Error(`No open round request for ${label} ${round}.`);
  }

  const ids = round === undefined ? [note] : (roundRequest?.comments ?? []);
  const notes = openNotesOf(designRoot, product, json).filter(({ id }) => ids.includes(id));
  if (note !== undefined && !notes.length) throw new Error(`No open note ${note} for ${label}.`);

  const addressedAt = new Date().toISOString();
  for (const { id, note: entry } of notes) {
    const addressed =
      round === undefined
        ? { by: 'agent', reason: 'note', addressedAt }
        : { by: 'agent', reason: 'round', addressedAt, round };
    writeJson(join(notesDirOf(designRoot, product), `${id}.json`), { ...entry, addressed });
  }

  if (round !== undefined) {
    const current = /** @type {SketchJson} */ (readJson(file));
    if (current.roundRequest?.requestedAt === roundRequest?.requestedAt && lastRoundOf(current) === round) {
      delete current.roundRequest;
      writeJson(file, current);
    }
  }

  console.log(`Addressed ${label} ${round === undefined ? `note ${note}` : `round ${round}`}.`);
  console.log(`Next: run ready --product ${product} --sketch ${sketch}, then keep wait running in the background.`);
}
