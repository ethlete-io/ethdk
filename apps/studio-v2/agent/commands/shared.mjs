import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentCommandOf } from '../../server/agent-line.mts';
import { isFolderName } from '../../server/http.mts';
import {
  designRootOf,
  lastRoundOf,
  notesDirOf,
  openNotesOf,
  readJson,
  sketchDirOf,
  subdirectories,
} from '../../server/sketch-actions.mts';
import { mergedNamesOf, namedPieceIn } from '../../server/merged-parts.mts';
import { readyKeysOf } from '../../server/sketch-ready.mts';
import { DIRECTION_ENTRY } from '../../server/sketch-store.mts';
import { clickTargetHintOf } from '../../server/click-targets.mts';

/** @typedef {import('../../server/sketch-actions.mts').SketchJson} SketchJson */
/** @typedef {import('../../server/sketch-actions.mts').NoteFile} NoteFile */
/** @typedef {{ designRoot: string; product?: string; project?: string; verbose?: boolean }} WorkOptions */
/** @typedef {{ next?: string; steps?: (string | { text: string })[]; detail: string; own?: boolean; once?: boolean }} WorkEntry */
/** @typedef {{ sketch: string; json: SketchJson }} PlannedSketch */
/** @typedef {{ designRoot: string; project?: string; product: string; layer?: string; name?: string; directions?: string; parent?: string; brief?: string }} CreateOptions */
/** @typedef {{ designRoot: string; product: string; sketch: string; note?: string; round?: string }} AddressedOptions */
/** @typedef {{ designRoot: string; product: string; part?: string; way?: string }} EditOptions */
/** @typedef {{ designRoot: string; project?: string; product: string; part?: string; component?: string }} SdkChangeOptions */
/** @typedef {{ designRoot: string; project?: string; product: string; sketch: string; blocks?: string; verbose?: boolean }} ReadyOptions */
/** @typedef {{ designRoot: string; product: string; sketch: string; drawing?: string; to?: string }} SortOptions */
/** @typedef {{ designRoot: string; product: string; sketch: string; direction?: string; description?: string; cost?: string }} DescribeOptions */
/** @typedef {{ designRoot: string; product: string; sketch: string; from?: string; to?: string }} CopyOptions */

export const DESCRIPTION_MAX = 200;

export const COST_MAX = 100;

export const DESCRIBE_PICTURE_WAIT = 10000;

export const PIECE_IMPORT_TEXT =
  'import its named piece by name and use the tag of that piece, never copy its markup; ' +
  'a board only presents a part and is never imported.';

export const NEW_STATE_SWITCH_TEXT =
  'A non-width state the change brings (pressed, rated, on) is an input of the part plus ' +
  '`export const switches = { rated: [false, true] } as const` (keys are its real inputs); Studio shows one ' +
  'switch per key and the after cell starts at the input default. Never draw a toggle control inside the part for it. ' +
  'Every button or link gets a target (href, a click that sets a state the template reads, an output, or ' +
  'data-et-action="opens:<part>"); a control that loads or sends draws loading, loaded and error as switch values.';

export const UNREADY = 'unready ';

/** @param {string} entry */
export const clickTargetTextOf = (entry) => {
  const hint = existsSync(entry) ? clickTargetHintOf(readFileSync(entry, 'utf8')) : null;

  return hint ? `\nSub-part candidates, one per click target: ${hint}.` : '';
};

/** @param {Map<string, WorkEntry>} work */
export const reportedWorkOf = (work) => [...work].filter(([key]) => !key.startsWith(UNREADY)).map(([, entry]) => entry);

export const OWN_WORK_COMMANDS = new Set([
  'create',
  'round',
  'addressed',
  'edit',
  'copy',
  'describe',
  'ready',
  'sort',
  'rebuild',
  'rebuild-round',
  'sdk-change',
  'use-element',
]);

export const agentCommand = agentCommandOf();

/** @param {string} value */
export const shellArgumentOf = (value) =>
  /^[\w@%+=:,./-]+$/u.test(value) ? value : `'${value.replaceAll("'", `'\\''`)}'`;

/** @param {NonNullable<SketchJson['change']>['containers']} containers */
export function changeContainerTextOf(containers) {
  const widths = (containers ?? []).flatMap(({ user, width }) => (width === null ? [] : [`${user} ${width} px`]));
  if (!widths.length) return '';

  return `Container widths: ${widths.join(', ')}; style them with @container rules in the part.`;
}

/** @param {string[]} texts */
export const namedControlsOf = (texts) => [
  ...new Set(texts.flatMap((text) => text.match(/\bet-[a-z][a-z0-9-]*/gu) ?? [])),
];

/**
 * @param {string} product
 * @param {string[]} [noteTexts]
 */
export const newControlTextOf = (product, noteTexts = []) => {
  const named = namedControlsOf(noteTexts);

  return (
    `A control the notes add (a button, an input, a toggle) comes from lookup: run ${agentCommand} ` +
    `lookup --product ${product} ${named.length ? named.join(' ') : '<name>'} and use the line it prints, never a plain HTML control.`
  );
};

/**
 * @param {string} product
 * @param {string} sketch
 * @param {string} id
 * @param {boolean} picked
 */
export const ownPartTextOf = (product, sketch, id, picked) =>
  picked
    ? 'A note that asks for a part of its own (a piece to reuse) is a sub-sketch, not a round: run ' +
      `${agentCommand} lookup --product ${product} <part name>; when it prints missing, run ${agentCommand} create ` +
      `--product ${product} --parent ${sketch} --layer <elements|components> --name <part name> before any round, ` +
      'because a round clears the pick create --parent starts from. If the note asks for nothing else, run ' +
      `addressed --product ${product} --sketch ${sketch} --note ${id} instead of the round.`
    : 'A note that asks for a part of its own (a piece to reuse) becomes a sub-sketch only after the user picks a ' +
      'direction, because create --parent starts from the pick: start no round for it and tell the user to pick.';

export const workspaceRoot = fileURLToPath(new URL('../../../..', import.meta.url));

export const layers = ['foundations', 'components', 'elements', 'pages'];

/** @param {string} dir */
export const oldLayoutReasonOf = (dir) =>
  existsSync(join(dir, 'shared'))
    ? 'shared/ folder'
    : existsSync(join(dir, 'sketch.json')) && 'baseline' in readJson(join(dir, 'sketch.json'))
      ? 'baseline in sketch.json'
      : null;

/**
 * The command that starts a new sketch of an old-layout sketch's part: it moves the old sketch out of `sketches/`.
 * @param {string} designRoot
 * @param {string} product
 * @param {string} target
 */
export const replaceOldLayoutCommandOf = (designRoot, product, target) => {
  const part = target.split('@')[0] ?? target;
  const [layer = '', name = ''] = part.split('/');

  return mergedNamesOf(designRoot, product).some((entry) => entry.part === part)
    ? `edit --product ${product} --part ${part} --way fix`
    : `create --product ${product} --layer ${layer} --name ${name}`;
};

/**
 * Moves an old-layout sketch, which Studio does not show, to `old-sketches/` so a new sketch of its part can start,
 * and returns its open notes for the new sketch to carry.
 * @param {string} designRoot
 * @param {string} product
 * @param {string} sketch
 */
export function moveOldLayoutSketch(designRoot, product, sketch) {
  const dir = sketchDirOf(designRoot, product, sketch);
  if (!oldLayoutReasonOf(dir)) return [];

  const notes = openNotesOf(designRoot, product, /** @type {SketchJson} */ (readJson(join(dir, 'sketch.json'))));
  const home = join(designRoot, product, 'old-sketches', sketch);
  const destination = existsSync(home) ? `${home}-${Date.now()}` : home;
  mkdirSync(dirname(destination), { recursive: true });
  renameSync(dir, destination);
  console.log(`Moved the old-layout sketch ${product}/${sketch} to ${destination}.`);

  return notes;
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} sketch
 * @param {{ id: string, note: NoteFile }[]} notes
 */
export function carryOldLayoutNotes(designRoot, product, sketch, notes) {
  if (!notes.length) return;

  const json = /** @type {SketchJson} */ (readJson(join(sketchDirOf(designRoot, product, sketch), 'sketch.json')));
  for (const { id, note } of notes)
    writeJson(join(notesDirOf(designRoot, product), `${id}.json`), {
      ...note,
      sketch: { target: json.target, variant: 'a', createdAt: json.createdAt, whole: true, round: lastRoundOf(json) },
    });
  console.log(`Carried the open notes ${notes.map(({ id }) => id).join(', ')} into ${product}/${sketch}.`);
}

export const piecedLayers = ['foundations', 'elements'];

export class UsageError extends Error {}

/**
 * @param {string} option
 * @param {string | undefined} value
 */
export function requireName(option, value) {
  if (!value || !isFolderName(value)) throw new UsageError(`--${option} needs a folder name or ID.`);
}

/**
 * @param {string} file
 * @param {unknown} value
 */
export function writeJson(file, value) {
  writeText(file, JSON.stringify(value, null, 2) + '\n');
}

/**
 * @param {string} file
 * @param {string | Buffer} content
 */
export function writeText(file, content) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, content);
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

/**
 * The nearest folder at or above `start` that holds `.ethlete/design`, so the CLI also runs from a direction folder;
 * `start` itself when none does.
 * @param {string} start
 */
export function projectRootAbove(start) {
  for (let dir = resolve(start); ; dir = dirname(dir)) {
    if (existsSync(designRootOf(dir))) return dir;
    if (dirname(dir) === dir) return resolve(start);
  }
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @returns {{ sketch: string; target: string }[]}
 */
export function openSketchesOf(designRoot, product) {
  return subdirectories(join(designRoot, product, 'sketches')).flatMap((sketch) => {
    const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
    if (!existsSync(file)) return [];
    const target = /** @type {SketchJson} */ (readJson(file)).target?.split('@')[0];

    return target ? [{ sketch, target }] : [];
  });
}

/** @param {string} sketchDir @param {string} key */
export function pieceOfDirection(sketchDir, key) {
  const file = join(sketchDir, key, DIRECTION_ENTRY);
  return existsSync(file) ? namedPieceIn(file) : null;
}

/**
 * The sub-sketch line that keeps direction a's named piece in every direction, read from a's file; null without one.
 * @param {string} sketchDir
 */
export function keptPieceLineOf(sketchDir) {
  const piece = pieceOfDirection(sketchDir, 'a');
  return piece
    ? `keep \`export class ${piece.name}\` and its selector ${piece.selector} in every direction: the parent imports them`
    : null;
}

/**
 * @param {string} option
 * @param {string | undefined} value
 * @param {number} max
 */
export function describedText(option, value, max) {
  const text = value?.trim() ?? '';
  if (!text || text.length > max || /[\r\n]/u.test(text))
    throw new Error(`--${option} needs one short line of text (at most ${max} characters).`);
  return text;
}

/**
 * @param {string} sketchDir
 * @param {SketchJson} json
 */
export function undescribedKeysOf(sketchDir, json) {
  return readyKeysOf(sketchDir, json).filter((key) => {
    const info = json.variantInfo?.[key];
    return !(info?.description && info.cost);
  });
}

/**
 * @param {string} product
 * @param {string} sketch
 */
export function describeCommandOf(product, sketch) {
  return `${describeArgsOf(product, sketch, '<key>')}, both in the user's language`;
}

/** @param {string} product @param {string} sketch @param {string} key */
export const describeArgsOf = (product, sketch, key) =>
  `describe --product ${product} --sketch ${sketch} --direction ${key} ` +
  '--description "<one sentence: the idea>" --cost "<what building it takes>"';

/** @param {string} product @param {string} sketch */
export const readyCommandOf = (product, sketch) => `ready --product ${product} --sketch ${sketch}`;

/** @param {string} product @param {string} sketch @param {string} round */
export const addressedCommandOf = (product, sketch, round) =>
  `addressed --product ${product} --sketch ${sketch} --round ${round}`;

/** @param {string} product @param {string} sketch @param {string} next */
export const describeThenOf = (product, sketch, next) =>
  `run for each: ${describeCommandOf(product, sketch)}; then run ${next}`;

/** @param {string} product @param {string} sketch */
export const partsChangeNextOf = (product, sketch) =>
  `${describeThenOf(product, sketch, readyCommandOf(product, sketch))}. The user merges all parts at once in Studio.`;

/**
 * @param {string} sketchDir
 * @param {SketchJson} json
 * @param {string} product
 * @param {string} sketch
 */
export function readyStepOf(sketchDir, json, product, sketch) {
  const missing = undescribedKeysOf(sketchDir, json);
  const ready = readyCommandOf(product, sketch);

  return missing.length
    ? `Then run for ${missing.join(', ')}: ${describeCommandOf(product, sketch)}; then run ${ready}.`
    : `Then run ${ready}.`;
}

/**
 * @param {string} product
 * @param {string} sketch
 */
/** @param {string} designRoot */
export function productsOf(designRoot) {
  const configFile = join(designRoot, 'config.json');
  const configured = existsSync(configFile)
    ? Object.keys(JSON.parse(readFileSync(configFile, 'utf8')).products ?? {})
    : [];
  return [...new Set([...subdirectories(designRoot), ...configured])];
}

/**
 * @param {string} designRoot
 * @returns {string}
 */
export function onlyProductOf(designRoot) {
  const products = productsOf(designRoot);
  const [only] = products;
  if (only && products.length === 1) return only;
  throw new Error(
    `lookup needs --product: ${designRoot} has ${products.length ? `the products ${products.join(', ')}` : 'no product'}.`,
  );
}
