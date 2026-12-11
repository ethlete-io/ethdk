import { transformAngularFileSync } from '@oxc-angular/vite/api';
import { createHash, randomUUID } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  watch,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { agentCommandOf } from '../server/agent-line.mts';
import {
  chooseSubSketchMode,
  combinesWidths,
  copyDirectionFiles,
  designRootOf,
  directionKeysOf,
  directionSelectorOf,
  editSelectorOf,
  emptyDirectionSource,
  isDrawn,
  isLayoutV2Sketch,
  lastRoundOf,
  mergedDirectionOf,
  notesDirOf,
  notesOf,
  awaitedBlocksOf,
  discardedChangesFileOf,
  discardedChangesOf,
  openChildrenOf,
  openNotesOf,
  openPartNotesOf,
  parentFolderOf,
  parentHostOf,
  parentLookOf,
  sketchFoldersOf,
  readJson,
  roundOf,
  SDK_MERGED_DIR,
  SDK_PRODUCT,
  sdkRootOf,
  sketchDirOf,
  startRound,
  subdirectories,
  subSketchPieceSource,
  withBoardSelector,
  writeFileMaking,
  writeNote,
  writePartNote,
} from '../server/sketch-actions.mts';
import {
  elementCopiesOf,
  restyleRulesOf,
  sharedControlStylesOf,
  unusedRestylesOf,
  withoutRestyles,
} from '../server/element-copies.mts';
import { unusedFontFamiliesOf } from '../server/product-assets.mts';
import { fetchFontsourceFamily, fontFamiliesOf } from '../server/product-fonts.mts';
import {
  changedClickTargetPartsOf,
  recordReportedLines,
  recordReportedMerges,
  recordReportedWork,
  reportedLinesOf,
  reportedMergesOf,
  reportedWorkOf as toldWorkOf,
} from '../server/reported-merges.mts';
import {
  productThemeEntriesOf,
  productThemeTokenLines,
  themeCssModuleOf,
  themeVarsOf,
} from '../server/product-theme.mts';
import {
  importLineOf,
  mergedNamesOf,
  mergedPartUsersOf,
  mergedPartsOf,
  namedPieceIn,
  openEditSketchOf,
  partImportPathOf,
  sdkImportLineOf,
} from '../server/merged-parts.mts';
import { writeNamedPiece } from '../server/named-piece.mts';
import { DESTINATION_USAGE, destinationTextOf, parseDestination } from '../server/drawing-destination.mts';
import { readDrawingSort, sortDrawing, subPartsOf, withSwitchesExport } from '../server/drawing-sort.mts';
import { newCaseHomeOf, pageDrawingsOf, switchesOfSource } from '../server/page-drawings.mts';
import { caseContextOf, caseTextOf, isSameProject, sdkCaseNotesFor } from '../server/part-cases.mts';
import {
  beginRebuild,
  publishRebuild,
  rebuildStateOf,
  startRebuildRound,
  writeRebuildVerdicts,
} from '../server/part-rebuild.mts';
import {
  buildsOnSdk,
  hasSdkComponents,
  SDK_BASE,
  boardEditLineOf,
  lookupLinesOf,
  lookupOutputOf,
  lookupPart,
  sdkComponentsOf,
  sdkTemplateOf,
  sdkUsageMarkupOf,
  sdkUsageTagOf,
} from './part-lookup.mjs';
import { layoutOf, switchFailuresOf } from '../server/sketch-clipped.mts';
import { checkedPartsOf, mergedChangeTextOf } from '../server/sketch-checking.mts';
import { markReady, readyKeysOf } from '../server/sketch-ready.mts';
import { startTypeErrorsOf, templateCheckOf, typeErrorsOf } from '../server/sketch-typecheck.mts';
import { startTemplateCheckOf } from '../server/template-check-worker.mts';
import { cellPicturesOf, rebuildVerdictsOf, unchangedUsersOf } from '../server/cell-picture.mts';
import { mergedContrastOf } from '../server/merged-contrast.mts';
import { colourPlaceholderGuidance, colourPlaceholdersOf } from '../server/colour-placeholders.mts';
import { cssOf } from '../server/source-css.mts';
import { contactSheetsOf, shownFileOf } from '../server/contact-sheet.mts';
import { DIRECTION_ENTRY } from '../server/sketch-store.mts';
import { clickTargetHintOf, clickTargetKindsOf } from '../server/click-targets.mts';
import { containerWidthsOf } from '../server/container-widths.mts';
import { productWidthsLineOf, productWidthsOf } from '../server/product-widths.mts';

/** @typedef {import('../server/sketch-actions.mts').SketchJson} SketchJson */
/** @typedef {import('../server/sketch-actions.mts').NoteFile} NoteFile */
/** @typedef {{ designRoot: string; product?: string; project?: string; verbose?: boolean }} WorkOptions */
/** @typedef {{ next?: string; steps?: (string | { text: string })[]; detail: string; own?: boolean; once?: boolean; themeOf?: string }} WorkEntry */
/** @typedef {{ sketch: string; json: SketchJson }} PlannedSketch */
/** @typedef {{ designRoot: string; project?: string; product: string; layer?: string; name?: string; directions?: string; parent?: string; brief?: string }} CreateOptions */
/** @typedef {{ designRoot: string; product: string; sketch: string; note?: string; round?: string }} AddressedOptions */
/** @typedef {{ designRoot: string; product: string; part?: string; way?: string }} EditOptions */
/** @typedef {{ designRoot: string; project?: string; product: string; part?: string; component?: string }} SdkChangeOptions */
/** @typedef {{ designRoot: string; project?: string; product: string; sketch: string; blocks?: string; verbose?: boolean }} ReadyOptions */
/** @typedef {{ designRoot: string; product: string; sketch: string; drawing?: string; to?: string }} SortOptions */
/** @typedef {{ designRoot: string; product: string; sketch: string; direction?: string; description?: string; cost?: string }} DescribeOptions */

const DESCRIPTION_MAX = 200;
const COST_MAX = 100;
const DESCRIBE_PICTURE_WAIT = 10000;

const SWITCHES_EXPORT_TEXT =
  "`export const switches = { variant: ['filled', 'tonal'], disabled: [false, true] } as const` " +
  '(keys are its real inputs; colour is never a switch, it comes from the theme). ' +
  'States are switches, never a gallery: the board draws the part once with each switch bound to its input.';

const PIECE_IMPORT_TEXT =
  'import its named piece by name and use the tag of that piece, never copy its markup; ' +
  'a board only presents a part and is never imported.';

const CONTAINER_QUERY_TEXT =
  'Studio draws each direction at each width: use @container queries in the part, never @media and never an input or switch for width differences. ' +
  'The part is its own container: `:host { display: block; container-type: inline-size; }` (never `display: contents`), ' +
  'and the @container rules style the elements inside the host, so each user gives the width of the slot it puts the part in.';

const NEW_STATE_SWITCH_TEXT =
  'A non-width state the change brings (pressed, rated, on) is an input of the part plus ' +
  '`export const switches = { rated: [false, true] } as const` (keys are its real inputs); Studio shows one ' +
  'switch per key and the after cell starts at the input default. Never draw a toggle control inside the part for it.';

const INTERACTION_STATES_TEXT =
  'Every click target (a, button, routerLink, (click)) gets :hover, :focus-visible and :active styles. ' +
  'Studio forces each state on the one click target of a part that draws exactly one itself: add no interaction ' +
  'input, switch or data-et-force for it. A part with more click targets shows their states in its sub-parts: ' +
  'ready names the candidates.';

const FOUNDATIONS_EVERY_PRODUCT_SETS = ['foundations/spacing', 'foundations/radius', 'foundations/logo'];

const UNREADY = 'unready ';

const LIGHT_BY_DEFAULT_TEXT =
  'Keep the product light: draw a dark surface, a dark section or a dark mode only when the user asks for it ' +
  'or the site the user names has one. Directions differ in hue, type and layout, never by turning a section dark.';

/** @param {string} entry */
const clickTargetTextOf = (entry) => {
  const hint = existsSync(entry) ? clickTargetHintOf(readFileSync(entry, 'utf8')) : null;

  return hint ? `\nSub-part candidates, one per click target: ${hint}.` : '';
};

/** @param {Map<string, WorkEntry>} work */
const reportedWorkOf = (work) => [...work].filter(([key]) => !key.startsWith(UNREADY)).map(([, entry]) => entry);

const OWN_WORK_COMMANDS = new Set([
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

/**
 * Marks the work keys `told` of the design root as told to the agent, so no later `wait` wakes for them.
 * @param {WorkOptions} options
 * @param {Iterable<string>} told
 * @param {string[]} [planned] keys a write the command is about to make adds; they count as current already
 */
async function recordToldWork(options, told, planned = []) {
  const keys = [...told, ...planned].filter((key) => !key.startsWith(UNREADY));
  const current = new Set([...(await openWork({ ...options, product: undefined })).keys(), ...planned]);
  recordReportedWork(options.designRoot, keys, current);
}

/**
 * Marks the work keys `planned` adds to its own sketch and its parent as told, before the command writes its
 * sketch.json: a `wait` running in parallel must never see them untold.
 * @param {{ designRoot: string; product: string }} options
 * @param {PlannedSketch} planned
 */
async function recordPlannedWork({ designRoot, product }, planned) {
  const work = new Map();
  const parent = planned.json.parent?.sketch;
  for (const sketch of [planned.sketch, ...(parent ? [parent] : [])])
    await addSketchWork(work, { designRoot, product, sketch, planned });
  await recordToldWork({ designRoot, product }, [], [...work.keys()]);
}

/**
 * Makes the writes of a sketch action, the sketch.json last and only after its work keys were marked told.
 * @param {{ designRoot: string; product: string }} options
 * @param {string} sketch
 * @param {[string, string | Buffer][]} writes
 */
async function writePlanned(options, sketch, writes) {
  const file = join(sketchDirOf(options.designRoot, options.product, sketch), 'sketch.json');
  for (const [path, content] of writes) if (path !== file) writeFileMaking(path, content);
  const json = writes.filter(([path]) => path === file).at(-1)?.[1];
  if (json === undefined) return;
  await recordPlannedWork(options, { sketch, json: JSON.parse(String(json)) });
  writeFileMaking(file, json);
}

const agentCommand = agentCommandOf();

/** @param {string} value */
const shellArgumentOf = (value) => (/^[\w@%+=:,./-]+$/u.test(value) ? value : `'${value.replaceAll("'", `'\\''`)}'`);

/** @param {NonNullable<SketchJson['change']>['containers']} containers */
function changeContainerTextOf(containers) {
  const widths = (containers ?? []).flatMap(({ user, width }) => (width === null ? [] : [`${user} ${width} px`]));
  if (!widths.length) return '';

  return `Container widths: ${widths.join(', ')}, where ${CONTAINER_QUERY_TEXT}`;
}

/** @param {string[]} texts */
const namedControlsOf = (texts) => [...new Set(texts.flatMap((text) => text.match(/\bet-[a-z][a-z0-9-]*/gu) ?? []))];

/**
 * @param {string} product
 * @param {string[]} [noteTexts]
 */
const newControlTextOf = (product, noteTexts = []) => {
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
const ownPartTextOf = (product, sketch, id, picked) =>
  picked
    ? 'A note that asks for a part of its own (a piece to reuse) is a sub-sketch, not a round: run ' +
      `${agentCommand} lookup --product ${product} <part name>; when it prints missing, run ${agentCommand} create ` +
      `--product ${product} --parent ${sketch} --layer <elements|components> --name <part name> before any round, ` +
      'because a round clears the pick create --parent starts from. If the note asks for nothing else, run ' +
      `addressed --product ${product} --sketch ${sketch} --note ${id} instead of the round.`
    : 'A note that asks for a part of its own (a piece to reuse) becomes a sub-sketch only after the user picks a ' +
      'direction, because create --parent starts from the pick: start no round for it and tell the user to pick.';
const workspaceRoot = fileURLToPath(new URL('../../..', import.meta.url));

const layers = ['foundations', 'components', 'elements', 'pages'];

/** @param {string} dir */
const oldLayoutReasonOf = (dir) =>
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
const replaceOldLayoutCommandOf = (designRoot, product, target) => {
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
function moveOldLayoutSketch(designRoot, product, sketch) {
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
function carryOldLayoutNotes(designRoot, product, sketch, notes) {
  if (!notes.length) return;

  const json = /** @type {SketchJson} */ (readJson(join(sketchDirOf(designRoot, product, sketch), 'sketch.json')));
  for (const { id, note } of notes)
    writeJson(join(notesDirOf(designRoot, product), `${id}.json`), {
      ...note,
      sketch: { target: json.target, variant: 'a', createdAt: json.createdAt, whole: true, round: lastRoundOf(json) },
    });
  console.log(`Carried the open notes ${notes.map(({ id }) => id).join(', ')} into ${product}/${sketch}.`);
}
const piecedLayers = ['foundations', 'elements'];

const help = `Usage: ${agentCommand} <command> [--project <dir>]
Example: ${agentCommand} create --product <p> --layer ${layers[0]} --name logo
Layers: ${layers.join(', ')}.
The project defaults to the current directory. A product is a folder under
<project>/.ethlete/design; a wrong --product lists the existing ones.

  create --product <p> --layer <layer> --name <name> [--directions a,b,c] [--brief "<what it is for>"]
         (for a page, pass --brief: what the user wants the page for, in their words; a page whose layout is
         given, such as legal text, an imprint or a list, needs one direction: --directions a)
  create --product <p> --layer <layer> --name <name> --parent <sketch>   (a sub-sketch for a missing part)
  create --new-product --product <p> ...   (starts product <p> in a project that has other products)
  lookup --product <p> <name>...   (merged part, @ethlete/components or missing: run before a sub-sketch)
  open [--product <p>] [--verbose]
  wait [--product <p>] [--timeout <seconds>] [--once] [--verbose]
  round --product <p> --sketch <id> [--from a,b] [--note "<text>"] [--directions]
        (--note: the round note when none is open; --directions: a worked-out sketch gets three directions to pick)
  addressed --product <p> --sketch <id> (--note <id> | --round <r>)
  copy --product <p> --sketch <id> --from a --to b,c   (draw a fully, copy it into the empty directions, then change only what differs)
  describe --product <p> --sketch <id> --direction <key> --description <text> --cost <text>   (--description: at most ${DESCRIPTION_MAX} characters; --cost: at most ${COST_MAX} characters)
  ready --product <p> --sketch <id> [--blocks <layer>/<name>,... | none] [--verbose]   (a pages sketch: the blocks of the page, see create)
  font --product <p> --family "<Family>" [--weights 400,700] [--styles normal,italic]   (fetches an open-licence Fontsource font)
  edit --product <p> --part <layer>/<name> [--way fix|directions]   (fix: a clear note, applied to a; directions: draw a, b, c)
  sort --product <p> --sketch <id> --drawing <id> --to <destination>   (an old drawing of a page change; --to ${DESTINATION_USAGE})
  sdk-change --product <p> --part <layer>/<name> --component <name>   (only when a note asks for it; needs an SDK checkout picked in Studio)
  use-element --product <p> --element elements/<name>   (one change of every merged part that copies the element)
  drop-restyles --product <p>   (one change that removes every unused control restyle)
  share-style --product <p> [--selector '[et-button].x']   (one change that moves a control restyle of several parts into one element)
  contrast --product <p>   (merged parts with text under WCAG AA in the running Studio; wait runs it after a theme merge)
  rebuild --product <p> --part <layer>/<name> --note <id> [--publish <map.json>]   (a note on one case of a matrix part)
  rebuild-round --product <p> --part <layer>/<name> --note <id>   (round 1 on the published rebuild)

Pass each argument quoted on the command line; a command kept in a zsh variable ($S) is not split into words, write it out or use an array.
Use --verbose for merged import lines in open and wait, full part lists in wait hints, and individual pictures,
repeated hints and all clipped elements in ready.

A part of a sketch that does not exist yet becomes a sub-sketch only when lookup says it is missing:
look up each part first, reuse a merged part or an @ethlete/components piece by import, and
create --parent refuses a name that is merged or in @ethlete/components.

Your only design input is the user's request and the merged parts this tool prints.
Never open other design material: no *-exploration.md, no other file or sketch folder
under .ethlete/design (older Studio data), no folder outside the project. Do not
list or search .ethlete/design yourself: create, edit, open and wait print what you need.
Write files only in the direction folders this tool prints and the product's assets folder
(and the wait log of step 2):
no helper scripts or scratch files anywhere else, not in /tmp either; edit the direction
files directly.

1. Run create, then fill only template and styles in each direction.component.ts.
   Use the product's theme tokens listed by role in the create output.
   The shells have et-button and et-input available. Each direction has its own
   style scope: style the host with :host and use any class name.
   A merged part is reused by import, never by copying its markup: create and wait --verbose
   print each merged part with its line, e.g. import FoundationsLogoPart from
   '@design/foundations/logo'; imports: [FoundationsLogoPart]; <its selector />.
   The default export is the part's board; a named export is its reusable piece,
   e.g. import { LogoMark } from '@design/foundations/logo'. A foundations or
   elements part exports that piece as a named component class beside the board.
   To change a merged part (e.g. to export a piece of its board), run edit: it opens
   an edit sketch with one direction a copied from the part. Edit a, run ready, and
   the user merges it in Studio. Never edit a merged part's folder directly.
   A note the user writes on a merged part arrives through wait or open. Run its lookup command first
   to see the merged part's users and any SDK candidates, then run its edit command.
   After edit, wait hands out how the user wants the change worked.
   edit and wait name the SDK components the part uses. If the note asks to change one of them in
   the SDK, run sdk-change first; otherwise work the change in the product. sdk-change opens a
   three-direction sketch of that component in the SDK checkout, and the product change waits for it.
   Import project images and SVGs with import url from '@assets/<file>' (files in
   .ethlete/design/<product>/assets/; also ?raw); never draw a gradient stand-in.
   When the user names an existing website, download its logo and photos into that
   assets folder yourself before drawing; ask the user only for what you cannot fetch.
   Ready refuses an unknown file.
   Icons come from the SDK: foundations/icons shows the ones the product inherits. To replace
   one, save assets/icons/<SDK icon name>.svg (e.g. assets/icons/et-check.svg); every cell
   then draws it. Never draw an SDK icon inline. A foundations/icons direction exports its own
   icons as { name, data } and draws no proof page of them: Studio shows them in a grid with names.
   Then run describe for each direction: --description is one sentence on the idea of
   the direction, --cost says briefly what building it would take, both in the language
   of the user's notes. Studio shows both
   beside the drawing, so the drawing itself carries no caption explaining the direction.
2. Run wait in the background with completion notifications. wait blocks until new work
   arrives (or --timeout runs out): in the foreground it stops you. It exits 0 for new work,
   or 2 on timeout. In Claude Code, run it as its own Bash call with run_in_background: true,
   with nothing chained before it:
     ${agentCommand} wait --product <p>
   In a plain shell, put the whole line in the background (a bare & covers only the last command):
     (${agentCommand} wait --product <p>; echo "exit $?") > wait.log 2>&1 &
   wait --once checks once without blocking (0 with open notes or round requests, 2 without) for headless runs.
3. Re-arm wait in the background after it returns: it reports everything not told yet,
   also work that arrived between waits, and nothing your own commands printed. Leave notes open until a round starts or a note is addressed.
   A saved note starts no round: the user collects notes and starts the round with "Neue Runde"
   in Studio, and wait reports the round request; until then start no round and change no direction.
   When a requested round's whole-sketch note on a worked-out sketch asks for more variants, wait
   prints round with --directions: it widens the round to three directions to pick from, never
   options in one direction. Only when the user asks for a round in chat run round yourself, with
   --note and their words; it derives from the directions carrying a direction note, and for a
   round note pass --from with the directions it names.
4. Fill template and styles in the requested round's direction folders, run describe
   for each new direction, then run addressed --round <r> to acknowledge the request and its notes. For feedback
   handled without a new round, edit the direction and use addressed --note <id>.
5. When every direction of the last round is done, run ready. It refuses a direction
   without description and cost, one that does not compile, has a type error, hardcoded colours, an --et-* var the product's
   theme does not define or a switch combination that fails: fix it and run ready again. A copy of a merged part's
   markup is a hint: import the part instead.
   A type error that waits for the merge of another part's open change is no fix for you: leave
   the sketch unready, tell the user to merge that change in Studio, and run ready after wait reports it.
   For a scoped rebuild, work out one render with its real inputs and switches. The user's merge replaces
   the old case matrix and the rebuild, and updates the placements that import the board in Studio.

Next: run create with --layer and --name for the part the user requested.`;

/** @type {Record<string, string[]>} */
const commandOptions = {
  create: ['product', 'layer', 'name', 'directions', 'parent', 'brief', 'new-product'],
  lookup: ['product'],
  open: ['product', 'verbose'],
  wait: ['product', 'timeout', 'once', 'verbose'],
  round: ['product', 'sketch', 'from', 'note', 'directions'],
  addressed: ['product', 'sketch', 'note', 'round'],
  describe: ['product', 'sketch', 'direction', 'description', 'cost'],
  copy: ['product', 'sketch', 'from', 'to'],
  ready: ['product', 'sketch', 'blocks', 'verbose'],
  edit: ['product', 'part', 'way'],
  sort: ['product', 'sketch', 'drawing', 'to'],
  font: ['product', 'family', 'weights', 'styles'],
  'sdk-change': ['product', 'part', 'component'],
  'use-element': ['product', 'element'],
  'drop-restyles': ['product'],
  'share-style': ['product', 'selector'],
  contrast: ['product'],
  rebuild: ['product', 'part', 'note', 'publish'],
  'rebuild-round': ['product', 'part', 'note'],
};

/** @param {string} value */
const isFolderName = (value) => /^[\w.-]+$/u.test(value) && value !== '.' && value !== '..';

class UsageError extends Error {}

/**
 * @param {string} option
 * @param {string | undefined} value
 */
function requireName(option, value) {
  if (!value || !isFolderName(value)) throw new UsageError(`--${option} needs a folder name or ID.`);
}

/**
 * @param {string} file
 * @param {unknown} value
 */
function writeJson(file, value) {
  writeText(file, JSON.stringify(value, null, 2) + '\n');
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} configFile
 */
function createProduct(designRoot, product, configFile) {
  mkdirSync(join(designRoot, product), { recursive: true });
  if (existsSync(configFile)) {
    const config = JSON.parse(readFileSync(configFile, 'utf8'));
    const base = Object.values(config.products ?? {}).find((entry) => entry?.base)?.base ?? '@ethlete/components';
    writeJson(configFile, { ...config, products: { ...config.products, [product]: { base } } });
  }
  console.log(`Created product ${product}.`);
}

/**
 * @param {string} file
 * @param {string | Buffer} content
 */
function writeText(file, content) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, content);
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

/** @param {CreateOptions} options */
async function createSketch({ designRoot, project, product, layer, name, directions, parent, brief }) {
  if (!layer || !layers.includes(layer)) throw new Error(`--layer needs one of ${layers.join(', ')}.`);
  if (!name || !/^[a-z0-9]+(-[a-z0-9]+)*$/u.test(name))
    throw new Error('--name needs a kebab-case name such as header.');

  const sketch = `${layer}-${name}`;
  const target = `${layer}/${name}`;

  const briefText = brief === undefined ? undefined : describedText('brief', brief, 400);
  const widths = layer === 'pages' ? productWidthsOf(designRoot, product) : undefined;

  if (parent !== undefined && directions !== undefined)
    throw new Error('A sub-sketch starts with direction a: drop --directions.');
  if (parent !== undefined && !/^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?$/u.test(parent))
    throw new Error('--parent needs a part name, its target such as elements/header, or a sketch folder.');
  const merged = mergedNamesOf(designRoot, product).find((entry) => entry.part === target);
  if (merged && (parent === undefined || merged.isTheme))
    throw new Error(`${target} is merged: change it with edit --product ${product} --part ${target}.`);
  if (parent !== undefined) {
    const found = lookupPart(designRoot, product, name);
    if (found.kind === 'board') throw new Error(boardEditLineOf(found, name));
  }
  const look = parent === undefined ? undefined : parentLookOf(designRoot, product, parent);
  if (parent !== undefined && !look) {
    const exists =
      parentFolderOf(designRoot, product, parent) ||
      mergedNamesOf(designRoot, product).some((entry) => entry.part.replace('/', '-') === parent);
    if (!exists)
      throw new Error(
        `No sketch ${product}/${parent}: --parent takes a part name, its target or a sketch folder. ` +
          `Sketch folders: ${sketchFoldersOf(designRoot, product).join(', ') || 'none'}.`,
      );
    throw new Error(
      `Parent sketch ${product}/${parent} has no picked direction: the user picks a parent direction first.`,
    );
  }

  if (parent !== undefined) {
    const found = lookupPart(designRoot, product, name);
    if (found.kind === 'merged' || found.kind === 'theme')
      throw new Error(
        `${layer}/${name} is not missing: ${lookupLinesOf(found, name)[0]}. Use it instead of a sub-sketch.`,
      );
  }

  const keys = (look ? 'a' : (directions ?? 'a,b,c')).split(',');
  if (new Set(keys).size !== keys.length || keys.some((key) => !/^[a-z]$/u.test(key))) {
    throw new Error('--directions needs distinct lowercase letters separated by commas.');
  }

  const openSketches = openSketchesOf(designRoot, product);
  if (layer !== 'foundations' && !hasTypography(designRoot, product, openSketches))
    throw new Error(
      `${product} has no typography yet: every product sets it first. Run create --product ${product} ` +
        `--layer foundations --name ${TYPOGRAPHY.split('/')[1]} (family as a web font via the font command, ` +
        'plus a size and weight scale); its open sketch is enough to go on.',
    );
  const isOld = (/** @type {{ sketch: string }} */ open) =>
    Boolean(oldLayoutReasonOf(sketchDirOf(designRoot, product, open.sketch)));
  const sameTarget = openSketches.find((open) => open.target === target && !isOld(open));
  if (sameTarget)
    throw new Error(
      `Sketch ${product}/${sameTarget.sketch} already exists and is open for ${target}: continue it, do not start a second one.`,
    );

  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const pageSwitches = look ? await subPartSwitchesOf(designRoot, product, look.folder, target) : null;
  const themeLines = await productThemeTokenLines({
    designRoot,
    product,
    themeCssModule: themeCssModuleOf(resolve(project ?? process.cwd()), workspaceRoot),
  });
  const oldNotes = openSketches
    .filter((open) => (open.target === target || open.sketch === sketch) && isOld(open))
    .flatMap((open) => moveOldLayoutSketch(designRoot, product, open.sketch));
  mkdirSync(dirname(sketchDir), { recursive: true });
  try {
    mkdirSync(sketchDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'EEXIST')
      throw new Error(`Sketch ${product}/${sketch} already exists.`, { cause: error });
    throw error;
  }

  try {
    for (const key of keys) {
      const dir = join(sketchDir, key);
      mkdirSync(dir);
      writeFileSync(
        join(dir, DIRECTION_ENTRY),
        !look
          ? emptyDirectionSource(directionSelectorOf(product, sketch, key))
          : pageSwitches
            ? withSwitchesExport(subSketchPieceSource(look, product, sketch, key, target), pageSwitches)
            : subSketchPieceSource(look, product, sketch, key, target),
      );
    }

    const json = {
      target,
      status: 'in progress',
      createdAt: new Date().toISOString(),
      ...(briefText ? { brief: briefText } : {}),
      ...(look ? { parent: { sketch: look.folder, direction: look.direction } } : {}),
      rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
      variantInfo: Object.fromEntries(keys.map((key) => [key, { round: 'r1', note: '' }])),
    };
    await recordPlannedWork({ designRoot, product }, { sketch, json });
    writeJson(join(sketchDir, 'sketch.json'), json);
  } catch (error) {
    rmSync(sketchDir, { recursive: true, force: true });
    throw error;
  }

  console.log(`Created ${product}/${sketch} r1 for ${target}.`);
  carryOldLayoutNotes(designRoot, product, sketch, oldNotes);
  if (briefText) console.log(`Brief: ${JSON.stringify(briefText)}`);
  if (widths) console.log(`Widths: ${productWidthsLineOf(widths)}; draw every direction in each of them.`);
  if (widths) console.log(CONTAINER_QUERY_TEXT);
  printNamedPieceRule(layer, !!look);
  printLayer(designRoot, product, layer, openSketches);
  if (!printMergedParts(designRoot, product, { ownPart: target, parentPart: look?.target }))
    console.log('No merged parts yet: draw from the request alone.');
  console.log(
    themeLines.length
      ? `Theme tokens:\n${themeLines.join('\n')}`
      : `Theme tokens: ${noThemeHintOf(designRoot, product)}`,
  );
  console.log(LIGHT_BY_DEFAULT_TEXT);
  printFoundationTokenHint(target);
  printWebFonts(designRoot, product);
  if (!look) {
    console.log(
      `Look up each part before you draw it: ${agentCommand} lookup --product ${product} <part>...; ` +
        (buildsOnSdk(designRoot, product)
          ? "it searches the merged parts and the project's @ethlete/components: use a merged part; an SDK hit is an offer, use it if it fits."
          : 'it searches the merged parts: use what it finds, never draw your own.'),
    );
    if (layer === 'pages')
      console.log(
        'Before any markup, list the visible blocks of the page (for example header, hero, card grid, footer) ' +
          'and run lookup for each block. ' +
          `Each block with no merged part${buildsOnSdk(designRoot, product) ? ' and no SDK hit' : ''} is its own part: ` +
          'draw whole pages first; these blocks become sub-sketches after the user picks a direction. ' +
          `You can name the blocks at ready: ready --product ${product} --sketch ${sketch} --blocks <layer>/<name>,... ` +
          '(every block of the page, also one a merged part or an SDK piece covers); after the pick wait prints the create --parent command of each block still missing.',
      );
    const isFirstPage =
      layer === 'pages' &&
      !openSketches.some(({ target: open }) => open.startsWith('pages/')) &&
      !mergedNamesOf(designRoot, product).some(({ part }) => part.startsWith('pages/'));
    if (isFirstPage) for (const line of missingLinesOf({ designRoot, product })) console.log(line);
  }
  console.log(
    'Do not open any other file under .ethlete/design or outside the project: it is older Studio data, not the design.',
  );
  if (look) {
    console.log(
      `Sub-sketch of ${product}/${parent} (${look.target}): direction a starts as ` +
        `a copy of ${look.isMerged ? `the merged ${look.target} (direction ${look.direction})` : `its picked direction ${look.direction}`}. ` +
        `Cut a in ${join(sketchDir, 'a', DIRECTION_ENTRY)} down to ${target} at once (keep the parent's look, drop everything that is not this part) and run describe for a, before the user sees the mode choice. ` +
        'Then the user chooses in Studio "So ausarbeiten" (work out a) or "Erst 3 Richtungen" (b, c and d start as copies of the cut-down a, and a stays as the parent version to compare against).',
    );
    const piece = pieceOfDirection(sketchDir, 'a');
    const host = look.isMerged
      ? `In the merged ${look.target} (${join(designRoot, product, look.target, DIRECTION_ENTRY)}, not a sketch direction)`
      : "In the parent's picked direction";
    console.log(
      piece
        ? `${host} replace the inline markup of this part with the piece: add ` +
            `\`import { ${piece.name} } from '@design/${layer}/${name}';\`, put ${piece.name} in its imports and ` +
            `<${piece.selector} /> where the markup was. The host then renders the child; a already exports ` +
            `${piece.name} with that tag, and every direction keeps both. Without that import the cell shows the child alone.`
        : `${host} replace the inline markup of this part with @design/${layer}/${name}: ` +
            `${PIECE_IMPORT_TEXT} The host then renders the child; every direction of the child keeps the piece's ` +
            'class name and tag. Without that import the cell shows the child alone.',
    );
    if (look.isMerged)
      console.log(
        `That file is the merged part: the change counts once saved, so run no ready for ${parent}, its sketch is gone.`,
      );
    if (pageSwitches)
      console.log(
        `The page's drawings sorted to ${target} give a its switches ${JSON.stringify(pageSwitches)}: ` +
          'keep each as an input of the piece, renamed to its real name when the cut-down part calls it differently.',
      );
    console.log("Next: run wait in the background; it prints the user's choice as work.");
    return;
  }
  if (layer === 'pages' && keys.length > 1)
    console.log(
      `Draw ${keys[0]} fully, then run copy --product ${product} --sketch ${sketch} --from ${keys[0]} ` +
        `--to ${keys.slice(1).join(',')} and change only what differs. A page whose layout is given ` +
        `(legal text, an imprint, a list) needs one direction: create … --directions ${keys[0]}.`,
    );
  console.log(
    `Next: fill ${keys.join('/')} template and styles in ${sketchDir}, run describe for each direction, ` +
      `then run ${readyCommandOf(product, sketch)}, then run wait in the background.`,
  );
  if (target !== TYPOGRAPHY || hasTypography(designRoot, product, openSketches)) return;

  const settled = new Set([
    ...mergedNamesOf(designRoot, product).map(({ part }) => part),
    ...openSketches.map(({ target: open }) => open),
  ]);
  for (const part of ['foundations/spacing', 'foundations/radius'].filter((part) => !settled.has(part))) {
    console.log(`A new product sets spacing and radius with its typography: creating ${part} too, with one direction.`);
    await createSketch({ designRoot, project, product, layer, name: part.split('/')[1], directions: 'a' });
  }
}

/**
 * @param {string} designRoot
 * @param {string} product
 */
function noThemeHintOf(designRoot, product) {
  const merged = mergedNamesOf(designRoot, product);
  if (merged.some(({ isTheme }) => isTheme)) return 'none available.';
  const exportsLine =
    'export colorThemes: ColorTheme[] and surfaceThemes: SurfaceTheme[] (types from @ethlete/core), ' +
    'or export const themes = { colorThemes, surfaceThemes }';
  const colors = 'foundations/colors';

  return merged.some(({ part }) => part === colors)
    ? `${colourPlaceholderGuidance} No merged part exports themes: run edit --product ${product} --part ${colors} and ` +
        `${exportsLine}; the user merges it, then tokens appear.`
    : `${colourPlaceholderGuidance} No merged part exports themes: create ${colors} and ${exportsLine}; ` +
        'the user merges it, then tokens appear.';
}

/**
 * The nearest folder at or above `start` that holds `.ethlete/design`, so the CLI also runs from a direction folder;
 * `start` itself when none does.
 * @param {string} start
 */
function projectRootAbove(start) {
  for (let dir = resolve(start); ; dir = dirname(dir)) {
    if (existsSync(designRootOf(dir))) return dir;
    if (dirname(dir) === dir) return resolve(start);
  }
}

const TYPOGRAPHY = 'foundations/typography';

/** @param {string} part */
function printFoundationTokenHint(part) {
  if (part === TYPOGRAPHY) {
    console.log(
      'Set the product’s fonts as --et-font-family (body text) and --et-font-family-heading (headings) on :host of this part, ' +
        'and use them as var(--et-font-family) and var(--et-font-family-heading) in its rules. Studio hands them to every cell.',
    );
    return;
  }
  if (part !== 'foundations/spacing' && part !== 'foundations/radius') return;

  console.log(
    'Set the product’s --et-spacing as one base length and express each spacing value as a multiple of it. ' +
      'Set the corner radius steps --et-radius-xs, --et-radius-sm, --et-radius-md, --et-radius-lg, --et-radius-xl and --et-radius-full. ' +
      'Declare them on :host of this part; Studio hands them to every cell. SDK defaults apply until then.',
  );
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {{ target: string }[]} openSketches
 */
function hasTypography(designRoot, product, openSketches) {
  return (
    openSketches.some(({ target }) => target === TYPOGRAPHY) ||
    mergedNamesOf(designRoot, product).some(({ part }) => part === TYPOGRAPHY)
  );
}

/**
 * @param {string} designRoot
 * @param {string} product
 */
function printWebFonts(designRoot, product) {
  const productDir = join(designRoot, product);
  const families = fontFamiliesOf(productDir);
  console.log(
    `Web fonts: ${families.length ? `${families.join(', ')} (use them by family name in font-family)` : 'none'}. ` +
      `A new font: ${agentCommand} font --product ${product} --family "<Family>" [--weights 400,700] [--styles normal,italic] ` +
      'fetches an open-licence (OFL, Apache, MIT) Fontsource font into the product; never download one yourself. ' +
      `A bought or own font: put <Family>-<weight>-<style>.woff2 into ${join(productDir, 'assets', 'fonts')} ` +
      "or add it on Studio's assets board.",
  );
  printUnusedFonts(designRoot, product);
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} [except]
 */
function printUnusedFonts(designRoot, product, except) {
  const unused = unusedFontFamiliesOf(designRoot, product).filter(
    (family) => family.toLowerCase() !== except?.toLowerCase(),
  );
  if (unused.length)
    console.log(
      `Unused fonts: ${unused.join(', ')} (no merged part or sketch uses them: ` +
        `delete their files from ${join(designRoot, product, 'assets', 'fonts')}).`,
    );
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @returns {{ sketch: string; target: string }[]}
 */
function openSketchesOf(designRoot, product) {
  return subdirectories(join(designRoot, product, 'sketches')).flatMap((sketch) => {
    const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
    if (!existsSync(file)) return [];
    const target = /** @type {SketchJson} */ (readJson(file)).target?.split('@')[0];

    return target ? [{ sketch, target }] : [];
  });
}

/** @param {number} count @param {string} noun */
const countOf = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/**
 * What each product still lacks: foundations every product sets, merged parts with a click target but no
 * :hover or :focus-visible, merged parts that copy a merged element's look, and unused control restyles.
 * A hint only: nothing waits for it.
 * @param {WorkOptions & { waiting?: boolean }} options
 */
function missingLinesOf({ designRoot, product, verbose = true, waiting = false }) {
  /** @type {Map<string, string[]>} */
  const statelessByProduct = new Map();
  const lines = (product ? [product] : subdirectories(designRoot)).flatMap((name) => {
    const merged = mergedNamesOf(designRoot, name);
    const open = openSketchesOf(designRoot, name);
    if (name === SDK_PRODUCT || (!merged.length && !open.length)) return [];

    const settled = new Set([...merged.map(({ part }) => part), ...open.map(({ target }) => target)]);
    const foundations = FOUNDATIONS_EVERY_PRODUCT_SETS.filter((part) => !settled.has(part));
    const stateless = merged.flatMap(({ part, file, isTheme }) => {
      if (isTheme || !existsSync(file)) return [];
      const source = readFileSync(file, 'utf8');
      return !(source.includes(':hover') && source.includes(':focus-visible')) && clickTargetKindsOf(source).length
        ? [part]
        : [];
    });
    if (stateless.length) statelessByProduct.set(name, stateless);

    return [
      ...copyLinesOf(designRoot, name, verbose),
      ...(foundations.length
        ? [
            `Still missing in ${name} (a hint, nothing blocks on it): ` +
              `${verbose ? foundations.join(', ') : countOf(foundations.length, 'foundation')}. Next: ` +
              (verbose ? foundations : foundations.slice(0, 1))
                .map(
                  (part) => `${agentCommand} create --product ${name} --layer foundations --name ${part.split('/')[1]}`,
                )
                .join('; ') +
              '.',
          ]
        : []),
    ];
  });

  const hints = waiting
    ? changedClickTargetPartsOf({ designRoot, product, partsByProduct: statelessByProduct })
    : statelessByProduct;
  for (const [name, parts] of hints) {
    lines.push(
      `Parts of ${name} with a click target but no :hover or :focus-visible (a hint, nothing blocks on it): ` +
        `${parts.join(', ')}. Next: ${agentCommand} edit --product ${name} --part <part> for each.` +
        (verbose ? ` ${INTERACTION_STATES_TEXT}` : ''),
    );
    if (!verbose) lines.push(INTERACTION_STATES_TEXT);
  }
  return lines;
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {boolean} verbose
 */
function copyLinesOf(designRoot, product, verbose) {
  const parts = mergedPartsOf(designRoot, product).map(({ part, file }) => ({
    part,
    source: readFileSync(file, 'utf8'),
  }));
  /** @type {Map<string, string[]>} */
  const copiesByElement = new Map();
  for (const { element, part, selector } of elementCopiesOf(parts))
    copiesByElement.set(element, [...(copiesByElement.get(element) ?? []), `${part} (${selector})`]);
  const unused = unusedRestylesOf(parts);
  const shared = sharedControlStylesOf(parts);

  return [
    ...[...copiesByElement].map(
      ([element, copies]) =>
        `Merged parts of ${product} that still copy ${element} instead of using it (a hint, nothing blocks on it): ` +
        `${verbose ? copies.join(', ') : countOf(copies.length, 'part')}. ` +
        `Next: ${agentCommand} use-element --product ${product} --element ${element}.`,
    ),
    ...(unused.length
      ? [
          `Unused control restyles in ${product}, no template of the part uses the class (a hint, nothing blocks on it): ` +
            `${verbose ? unused.map(({ part, selector }) => `${part} (${selector})`).join(', ') : countOf(unused.length, 'part')}. ` +
            `Next: ${agentCommand} drop-restyles --product ${product}.`,
        ]
      : []),
    ...shared.map(
      ({ selector, parts: users }) =>
        `${selector} styles the control the same way in ${verbose ? users.join(', ') : `${users.length} parts`}: ` +
        'one product-wide style in every part ' +
        `(a hint, nothing blocks on it). Next: ${agentCommand} share-style --product ${product} --selector '${selector}'.`,
    ),
  ];
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} layer
 * @param {{ sketch: string; target: string }[]} openSketches
 */
function printLayer(designRoot, product, layer, openSketches) {
  const inLayer = (/** @type {string} */ part) => part.startsWith(`${layer}/`);
  const parts = mergedNamesOf(designRoot, product)
    .map(({ part }) => part)
    .filter(inLayer);
  const open = openSketches.filter(({ target }) => inLayer(target));

  console.log(`Merged ${layer} parts: ${parts.length ? parts.join(', ') : 'none'}.`);
  console.log(
    `Parts in progress in ${layer} (open sketches, not a reference): ` +
      `${
        open.length
          ? open
              .map(({ target }) => target)
              .sort()
              .join(', ')
          : 'none'
      }.`,
  );
}

/** @param {string} layer @param {boolean} [isSubSketch] */
function printNamedPieceRule(layer, isSubSketch = false) {
  if (!isSubSketch && !piecedLayers.includes(layer)) return;
  console.log(
    `Other parts reuse this ${layer} part: export its reusable piece as a named component class beside the board, ` +
      "e.g. for a logo the mark alone: @Component({ selector: 'et-logo-mark', ... }) export class LogoMark {}. " +
      'The default export stays the board and shows the piece through its tag; other parts import the piece by name.',
  );
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} part
 * @param {string[]} [quotedNotes] the user's notes, quoted directly above the hint
 */
function sdkChangeHintOf(designRoot, product, part, quotedNotes = []) {
  if (!buildsOnSdk(designRoot, product)) return '';
  const used = sdkComponentsOf(designRoot, product, part);
  if (!used.length) return '';
  const names = used.map(({ name }) => name);
  const listed = used.map(({ selector, className }) => (className ? `${selector} (${className})` : selector));
  const quote = quotedNotes.length ? `The user's note: ${quotedNotes.join(', ')}\n` : '';
  return (
    `${quote}SDK components in ${product}/${part}: ${listed.join(', ')}. ` +
    `If this note asks to change ${used.map(({ selector }) => selector).join(' or ')} in the SDK, run sdk-change first; ` +
    `otherwise work the change in the product. ${agentCommand} sdk-change --product ${product} ` +
    `--part ${part} --component ${names.length === 1 ? names[0] : `<one of ${names.join(', ')}>`}`
  );
}

/** @param {string} name */
const sdkPieceNameOf = (name) =>
  `Sdk${name
    .split('-')
    .map((word) => (word[0] ?? '').toUpperCase() + word.slice(1))
    .join('')}`;

/**
 * @param {import('./part-lookup.mjs').SdkComponentUse} found
 * @param {string} sdkRoot
 */
const sdkPieceSourceOf = (found, sdkRoot) => {
  const piece = sdkPieceNameOf(found.name);
  if (found.isDirective)
    return {
      angular: ['Directive'],
      sdk: [found.className ?? ''],
      other: [],
      source: `@Directive({ selector: '${found.selector}' })\nexport class ${piece} extends ${found.className} {}\n`,
    };
  const copied = sdkTemplateOf(sdkRoot, found.className ?? '');
  const lines = copied?.importLines ?? [];
  const sdkNames = lines
    .filter((line) => line.endsWith("'@ethlete/components';"))
    .flatMap(
      (line) =>
        /\{([^}]*)\}/u
          .exec(line)?.[1]
          ?.split(',')
          .map((entry) => entry.trim()) ?? [],
    );
  return {
    angular: ['Component'],
    sdk: [found.className ?? '', ...sdkNames],
    other: lines.filter((line) => !line.endsWith("'@ethlete/components';")),
    source: `@Component({
  selector: '${found.selector}',
  template: \`${copied?.template ?? '<ng-content />'}\`,
  imports: [${copied?.names.join(', ') ?? ''}],
})
export class ${piece} extends ${found.className} {}
`,
  };
};

/**
 * The SDK direction: a named piece that extends the SDK class under its own selector, so a product renders it with the
 * class's inputs, and a default export that shows it.
 * @param {string} selector
 * @param {import('./part-lookup.mjs').SdkComponentUse} found
 * @param {string} markup
 * @param {string} sdkRoot
 */
const sdkDirectionSource = (selector, found, markup, sdkRoot) => {
  const show = (/** @type {string} */ imports) => `@Component({
  selector: '${selector}',
  template: \`${markup}\`,
  imports: [${imports}],
  styles: \`:host { display: block; }\`,
})
export default class DirectionComponent {}
`;
  if (!found.className) return `import { Component } from '@angular/core';\n\n${show('')}`;
  const piece = sdkPieceSourceOf(found, sdkRoot);
  const angular = [...new Set(['Component', ...piece.angular])].sort();
  return [
    `import { ${angular.join(', ')} } from '@angular/core';`,
    ...piece.other,
    `import { ${[...new Set(piece.sdk)].join(', ')} } from '@ethlete/components';`,
    '',
    piece.source,
    show(sdkPieceNameOf(found.name)),
  ].join('\n');
};

/** @param {SdkChangeOptions} options */
async function sdkChange({ designRoot, project, product, part, component }) {
  if (!buildsOnSdk(designRoot, product))
    throw new Error(
      `sdk-change needs "base": "${SDK_BASE}" for ${product} in ${join(designRoot, 'config.json')}: ` +
        'without it the product does not build on the SDK, so work the change in the product only.',
    );
  const sdkRoot = sdkRootOf();
  if (!sdkRoot)
    throw new Error(
      'sdk-change needs an SDK checkout: the user picks one in Studio under "SDK-Checkouts". ' +
        'Without it, work the change in the product only.',
    );
  const sdkDesign = designRootOf(sdkRoot);
  if (!existsSync(join(sdkDesign, SDK_PRODUCT)))
    throw new Error(`The SDK checkout ${sdkRoot} has no .ethlete/design/${SDK_PRODUCT}: pick another one in Studio.`);
  if (product === SDK_PRODUCT) throw new Error('--product needs the product whose part uses the SDK component.');
  const merged = mergedNamesOf(designRoot, product).map((entry) => entry.part);
  if (!part || !merged.includes(part))
    throw new Error(`--part needs a merged part of ${product}: ${merged.join(', ') || 'none merged yet'}.`);
  const used = sdkComponentsOf(designRoot, product, part);
  const found = used.find(({ name }) => name === component);
  if (!found)
    throw new Error(
      `--component needs an SDK component ${part} uses: ${used.map(({ name }) => name).join(', ') || 'it uses none'}.`,
    );

  const [layer = '', name = ''] = part.split('/');
  const changeSketch = `${layer}-${name}`;
  const changeFile = join(sketchDirOf(designRoot, product, changeSketch), 'sketch.json');
  const change = /** @type {SketchJson | null} */ (existsSync(changeFile) ? readJson(changeFile) : null);
  if (!change?.change || change.change.part !== part)
    throw new Error(`No open change of ${part}: run ${agentCommand} edit --product ${product} --part ${part} first.`);
  if (change.waitsFor)
    throw new Error(
      `${product}/${changeSketch} already waits for ${change.waitsFor.product}/${change.waitsFor.sketch}.`,
    );

  const sketch = `components-${found.name}`;
  const sketchDir = sketchDirOf(sdkDesign, SDK_PRODUCT, sketch);
  if (existsSync(sketchDir)) throw new Error(`SDK sketch ${SDK_PRODUCT}/${sketch} already exists: finish it first.`);

  const projectRoot = resolve(project ?? process.cwd());
  const tag = `et-${found.name}`;
  const markup =
    sdkUsageMarkupOf(readFileSync(join(designRoot, product, part, DIRECTION_ENTRY), 'utf8'), found.name) ??
    (found.selector.trim().startsWith(tag) ? `<${tag}></${tag}>` : `<div ${tag}></div>`);
  const themeLines = await productThemeTokenLines({
    designRoot,
    product,
    themeCssModule: themeCssModuleOf(projectRoot, workspaceRoot),
  });
  const keys = ['a', 'b', 'c'];
  for (const key of keys)
    writeFileMaking(
      join(sketchDir, key, DIRECTION_ENTRY),
      sdkDirectionSource(directionSelectorOf(SDK_PRODUCT, sketch, key), found, markup, sdkRoot),
    );
  writeJson(join(sketchDir, 'sketch.json'), {
    target: `components/${found.name}`,
    status: 'in progress',
    createdAt: new Date().toISOString(),
    sdkFor: { project: projectRoot, product, part, sketch: changeSketch },
    rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
    variantInfo: Object.fromEntries(keys.map((key) => [key, { round: 'r1', note: '' }])),
  });
  writeJson(changeFile, { ...change, waitsFor: { product: SDK_PRODUCT, sketch } });

  const texts = new Map(notesOf(designRoot, product).map(({ id, note }) => [id, note.text]));
  const hasNote = change.change.notes.length > 0;
  console.log(
    `Created SDK sketch ${SDK_PRODUCT}/${sketch} for components/${found.name} in ${sketchDir}: a, b and c start as ` +
      `today's ${found.selector}${found.className ? ` (${found.className})` : ''} as ${product}/${part} uses it.`,
  );
  console.log(`The product change ${product}/${changeSketch} waits for it until the user merges it in Studio.`);
  for (const id of change.change.notes)
    console.log(`The user's note on ${part}: ${JSON.stringify(texts.get(id) ?? '')}`);
  if (found.inputs.length) console.log(`Inputs today: ${found.inputs.join(', ')}.`);
  console.log(
    themeLines.length
      ? `Theme tokens (${product}):\n${themeLines.join('\n')}`
      : `Theme tokens: ${noThemeHintOf(designRoot, product)}`,
  );
  console.log(
    `Next: draw a, b and c as clearly different ways to change ${found.selector}` +
      `${hasNote ? ' for the note' : ''}, in the look of ${product}; keep its inputs and add an input only for ` +
      `a state the ${hasNote ? 'note' : 'change'} brings. ` +
      (found.className
        ? `Draw the change in ${sdkPieceNameOf(found.name)} (selector ${found.selector}, extends ` +
          `${found.className}): its template and its own :host styles; the default export only shows it. `
        : '') +
      'Then run for each: ' +
      `${describeCommandOf(SDK_PRODUCT, sketch)}; then run ready --product ${SDK_PRODUCT} --sketch ${sketch}.`,
  );
}

/**
 * Creates a change of several merged parts in one sketch: direction a, b, ... is a copy of each part, and one merge
 * writes them all.
 * @param {{ designRoot: string; product: string; sketch: string; title: string; parts: string[]; transform?: (part: string, source: string) => string; created?: { part: string; styles: string } }} options
 */
function createPartsChange({ designRoot, product, sketch, title, parts, transform, created }) {
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  if (existsSync(sketchDir)) throw new Error(`Sketch ${product}/${sketch} already exists: finish it first.`);
  const changedPartsOf = (/** @type {string} */ open) => {
    const json = /** @type {SketchJson} */ (readJson(join(sketchDirOf(designRoot, product, open), 'sketch.json')));
    return json.change?.parts?.map((entry) => entry.part) ?? [];
  };
  const openTargets = new Set(
    openSketchesOf(designRoot, product).flatMap((entry) => [entry.target, ...changedPartsOf(entry.sketch)]),
  );
  const open = parts.filter((part) => openTargets.has(part));
  const free = parts.filter((part) => !openTargets.has(part));
  if (!free.length) throw new Error(`Finish the open sketch of ${open.join(', ')} first.`);
  if (open.length)
    console.log(`Left out, each has an open sketch: ${open.join(', ')}. Finish it, then run this command again.`);

  /** @type {{ part: string; direction: string; created?: boolean }[]} */
  const changed = free.map((part, index) => ({ part, direction: String.fromCharCode(97 + index) }));
  for (const { part, direction } of changed) {
    cpSync(join(designRoot, product, part), join(sketchDir, direction), { recursive: true });
    const entry = join(sketchDir, direction, DIRECTION_ENTRY);
    const source = readFileSync(entry, 'utf8');
    const selector = directionSelectorOf(product, sketch, direction);
    writeText(entry, withBoardSelector(transform ? transform(part, source) : source, selector));
  }
  if (created) {
    const direction = String.fromCharCode(97 + changed.length);
    mkdirSync(join(sketchDir, direction), { recursive: true });
    writeText(
      join(sketchDir, direction, DIRECTION_ENTRY),
      emptyDirectionSource(directionSelectorOf(product, sketch, direction), created.styles),
    );
    changed.push({ part: created.part, direction, created: true });
  }
  const target = `changes/${sketch}`;
  writeJson(join(sketchDir, 'sketch.json'), {
    target,
    status: 'in progress',
    createdAt: new Date().toISOString(),
    rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
    variantInfo: Object.fromEntries(changed.map(({ direction }) => [direction, { round: 'r1', note: '' }])),
    mode: 'work-out',
    change: { part: target, title, notes: [], parts: changed },
  });

  return { sketchDir, changed };
}

/** @param {string} name */
const titleCaseOf = (name) =>
  name
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

const controlOf = (/** @type {string} */ selector) => /^\[(?:et-)?([\w-]+)\]/u.exec(selector)?.[1] ?? 'control';

const controlNameOf = (/** @type {string} */ selector) => titleCaseOf(controlOf(selector));

/** @param {{ designRoot: string; product: string; element?: string }} options */
function useElement({ designRoot, product, element = '' }) {
  const parts = mergedPartsOf(designRoot, product).map(({ part, file }) => ({
    part,
    source: readFileSync(file, 'utf8'),
  }));
  const copies = elementCopiesOf(parts).filter((copy) => copy.element === element);
  if (!copies.length) {
    const elements = [...new Set(elementCopiesOf(parts).map((copy) => copy.element))];
    throw new Error(
      `No merged part of ${product} copies ${element || '--element'}. Elements with copies: ${elements.join(', ') || 'none'}.`,
    );
  }
  const name = element.split('/')[1] ?? element;
  const sketch = `uses-${name}`;
  const { sketchDir, changed } = createPartsChange({
    designRoot,
    product,
    sketch,
    title: `${titleCaseOf(name)} statt Kopien`,
    parts: [...new Set(copies.map(({ part }) => part))],
  });
  const piece = namedPieceIn(join(designRoot, product, element, DIRECTION_ENTRY));
  const use = piece
    ? `<${piece.selector}> (import { ${piece.name} } from '${partImportPathOf(element)}')`
    : `${element} (import it from '${partImportPathOf(element)}')`;

  console.log(`Created change ${product}/${sketch}: one direction per merged part that copies ${element}.`);
  for (const { part, direction } of changed) {
    const selectors = copies.filter((copy) => copy.part === part).map((copy) => copy.selector);
    console.log(`  ${direction}: ${part}, copies ${element} as ${selectors.join(', ')}`);
  }
  console.log(
    `Next: in each direction in ${sketchDir}, use ${use} in place of the copied class and drop the copied rule; ` +
      `keep everything else as merged. Then run ${describeCommandOf(product, sketch)} for each, and ` +
      `ready --product ${product} --sketch ${sketch}. The user merges all parts at once in Studio.`,
  );
}

/** @param {{ designRoot: string; product: string }} options */
function dropRestyles({ designRoot, product }) {
  const parts = mergedPartsOf(designRoot, product).map(({ part, file }) => ({
    part,
    source: readFileSync(file, 'utf8'),
  }));
  const unused = unusedRestylesOf(parts);
  if (!unused.length) throw new Error(`No merged part of ${product} has an unused control restyle.`);
  const selectorsOf = (/** @type {string} */ part) =>
    unused.filter((entry) => entry.part === part).map(({ selector }) => selector);
  const sketch = 'drop-restyles';
  const controls = [...new Set(unused.map(({ selector }) => controlNameOf(selector)))];
  const { sketchDir, changed } = createPartsChange({
    designRoot,
    product,
    sketch,
    title:
      controls.length === 1
        ? `Ungenutzte ${controls[0]}-Stile entfernen`
        : `Ungenutzte Stile von ${controls.join(', ')} entfernen`,
    parts: [...new Set(unused.map(({ part }) => part))],
    transform: (part, source) => withoutRestyles(source, selectorsOf(part)),
  });
  const kept = changed.filter(({ part, direction }) =>
    selectorsOf(part).some((selector) =>
      readFileSync(join(sketchDir, direction, DIRECTION_ENTRY), 'utf8').includes(selector),
    ),
  );

  console.log(`Created change ${product}/${sketch}: one direction per merged part, its unused restyles removed.`);
  for (const { part, direction } of changed)
    console.log(`  ${direction}: ${part}, drops ${selectorsOf(part).join(', ')}`);
  for (const { part, direction } of kept)
    console.log(`  ${direction}: ${part} still holds ${selectorsOf(part).join(', ')}: remove the rule by hand.`);
  console.log(
    `Next: run ${describeCommandOf(product, sketch)} for each, then ready --product ${product} --sketch ${sketch}. ` +
      'The user merges all parts at once in Studio.',
  );
}

/** @param {{ designRoot: string; product: string; selector?: string }} options */
function shareStyle({ designRoot, product, selector }) {
  const parts = mergedPartsOf(designRoot, product).map(({ part, file }) => ({
    part,
    source: readFileSync(file, 'utf8'),
  }));
  const styles = sharedControlStylesOf(parts);
  const style = selector ? styles.find((entry) => entry.selector === selector) : styles.length === 1 ? styles[0] : null;
  if (!style)
    throw new Error(
      `${selector ? `No two merged parts of ${product} share ${selector}.` : 'Name the style with --selector.'} ` +
        `Shared control restyles: ${styles.map((entry) => `'${entry.selector}' (${entry.parts.join(', ')})`).join(', ') || 'none'}.`,
    );
  const className = style.selector.split('.')[1] ?? '';
  const element = `elements/${className}-${controlOf(style.selector)}`;
  if (existsSync(join(designRoot, product, element))) throw new Error(`${element} already exists: pick another name.`);
  const source = parts.find(({ part }) => part === style.parts[0])?.source ?? '';
  const sketch = `shares-${element.split('/')[1]}`;
  const { sketchDir, changed } = createPartsChange({
    designRoot,
    product,
    sketch,
    title: `${controlNameOf(style.selector)}-Stil .${className} in einem Element`,
    parts: style.parts,
    transform: (_, partSource) => withoutRestyles(partSource, [style.selector]),
    created: { part: element, styles: restyleRulesOf(source, style.selector).join('\n') },
  });
  const made = changed.find((entry) => entry.created);

  console.log(`Created change ${product}/${sketch}: ${style.selector} moves out of every part into ${element}.`);
  for (const { part, direction } of changed)
    console.log(`  ${direction}: ${part}${part === element ? ', new, holds the rule' : `, drops ${style.selector}`}`);
  console.log(
    `Next: in ${made ? join(sketchDir, made.direction) : sketchDir}, export ${element} as a component that renders the ` +
      `styled control and takes what its users pass (text, link, variant); in each other direction use it in place of ` +
      `the control with class ${className}. Then run ${describeCommandOf(product, sketch)} for each, and ` +
      `ready --product ${product} --sketch ${sketch}. The user merges all parts at once in Studio.`,
  );
}

/** @param {EditOptions} options */
async function editPart({ designRoot, product, part, way = 'fix' }) {
  if (way !== 'fix' && way !== 'directions') throw new Error('--way takes fix or directions.');
  const mergedNames = mergedNamesOf(designRoot, product);
  const merged = mergedNames.map((entry) => entry.part);
  const isTheme = mergedNames.some((entry) => entry.part === part && entry.isTheme);
  if (!part || !merged.includes(part))
    throw new Error(`--part needs a merged part of ${product}: ${merged.join(', ') || 'none merged yet'}.`);

  const [layer = '', name = ''] = part.split('/');
  const sketch = `${layer}-${name}`;
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const oldNotes = moveOldLayoutSketch(designRoot, product, sketch);
  const stillDiscarded = discardedChangesOf(designRoot, product).filter((entry) => entry.part !== part);
  if (stillDiscarded.length !== discardedChangesOf(designRoot, product).length)
    writeJson(discardedChangesFileOf(designRoot, product), stillDiscarded);
  if (existsSync(sketchDir)) throw new Error(`Sketch ${product}/${sketch} already exists: finish it first.`);
  const containers = await containerWidthsOf(designRoot, product, part);

  cpSync(join(designRoot, product, part), join(sketchDir, 'a'), { recursive: true });
  const entry = join(sketchDir, 'a', DIRECTION_ENTRY);
  const source = readFileSync(entry, 'utf8');
  writeText(entry, withBoardSelector(source, editSelectorOf(product, sketch, source)));
  for (const { id, note } of oldNotes)
    writeJson(join(notesDirOf(designRoot, product), `${id}.json`), { ...note, part, sketch: undefined });
  const notes = openPartNotesOf(designRoot, product, part);
  const addressedAt = new Date().toISOString();
  for (const { id, note } of notes)
    writeJson(join(notesDirOf(designRoot, product), `${id}.json`), {
      ...note,
      addressed: { by: 'agent', reason: 'edit', addressedAt },
    });
  const json = {
    target: part,
    status: 'in progress',
    createdAt: addressedAt,
    rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
    variantInfo: { a: { round: 'r1', note: '' } },
    change: { part, notes: notes.map(({ id }) => id), ...(containers.length ? { containers } : {}) },
  };
  await recordPlannedWork({ designRoot, product }, { sketch, json });
  writeJson(join(sketchDir, 'sketch.json'), json);

  console.log(`Created edit sketch ${product}/${sketch} for the merged part ${part}: direction a is a copy of it.`);
  for (const { note } of notes) console.log(`The user's note on ${part}: ${JSON.stringify(note.text)}`);
  const containerText = changeContainerTextOf(containers);
  if (containerText) console.log(containerText);
  const sdkHint = sdkChangeHintOf(designRoot, product, part);
  if (sdkHint) console.log(`${sdkHint}.`);
  printFoundationTokenHint(part);
  if (!isTheme) printNamedPieceRule(layer);
  printMergedParts(designRoot, product, { ownPart: part });
  const asked = notes.map(({ note }) => JSON.stringify(note.text)).join(', ');
  const sortStep = await sortStepOf(designRoot, product, sketch, json);
  if (sortStep) console.log(sortStep);
  const directions = way === 'directions';
  if ((notes.length || directions) && !readJson(join(sketchDir, 'sketch.json')).mode) {
    /** @type {[string, string | Buffer][]} */
    const writes = [];
    const chosen = chooseSubSketchMode({
      designRoot,
      product,
      sketch,
      mode: directions ? 'three-directions' : 'work-out',
      write: (file, content) => writes.push([file, content]),
      byAgent: true,
    });
    if (!chosen.ok) throw new Error(chosen.reason);
    await writePlanned({ designRoot, product }, sketch, writes);
  }
  const chosenJson = /** @type {SketchJson} */ (readJson(join(sketchDir, 'sketch.json')));
  const keys = directionKeysOf(sketchDir, chosenJson);
  console.log(
    !notes.length && !directions
      ? `Next: edit a in ${sketchDir}. ${readyStepOf(sketchDir, json, product, sketch)} The user merges it in Studio.`
      : directions
        ? `Next: draw ${keys.join(', ')} in ${sketchDir} as clearly different ways to ` +
          `${asked ? `apply the user's notes ${asked}` : `change ${part}`} ` +
          `(each starts as the merged ${part}); run ${describeCommandOf(product, sketch)} for each. ` +
          `${newControlTextOf(product)} ${NEW_STATE_SWITCH_TEXT} ${readyStepOf(sketchDir, chosenJson, product, sketch)} ` +
          'The user picks one in Studio.'
        : `Next: apply the user's notes ${asked} to direction a in ${join(sketchDir, 'a')} now. ` +
          `${newControlTextOf(product)} ${NEW_STATE_SWITCH_TEXT} ${readyStepOf(sketchDir, chosenJson, product, sketch)} ` +
          'The user merges it in Studio.',
  );
}

/**
 * @param {string} part
 * @param {{ isDefault: boolean }[]} exports
 */
const isFoundationsBoard = (part, exports) =>
  part.startsWith('foundations/') && exports.every(({ isDefault }) => isDefault);

/**
 * @param {string} designRoot
 * @param {string | undefined} product
 * @param {{ ownPart?: string, parentPart?: string, verbose?: boolean }} [options]
 */
function printMergedParts(designRoot, product, { ownPart, parentPart, verbose = true } = {}) {
  const parts = (product ? [product] : subdirectories(designRoot)).flatMap((name) =>
    piecedPartsOf(designRoot, name)
      .filter(({ part, exports }) => part !== ownPart && !isFoundationsBoard(part, exports))
      .map((part) => ({ product: name, part })),
  );

  const withPieces = parts.filter(({ part }) => part.exports.some(({ isDefault }) => !isDefault));
  if (!verbose) {
    console.log(`${withPieces.length} merged parts with pieces: run lookup <name> for the import line`);
    return withPieces.length > 0;
  }
  if (!parts.length) return false;
  console.log(`Merged parts to reuse, where each one appears: ${PIECE_IMPORT_TEXT}`);
  for (const { product: name, part } of withPieces)
    for (const partExport of part.exports.filter(({ isDefault }) => !isDefault))
      console.log(`  ${name}/${part.part} ${partExport.name}: ${importLineOf(part, partExport)}`);
  const changingUsers = new Map(
    [...new Set(parts.map(({ product: name }) => name))].map((name) => [
      name,
      changeUsersOf(designRoot, name, ownPart),
    ]),
  );
  const boardsOnly = parts.filter(
    ({ product: name, part }) =>
      part.part !== parentPart &&
      part.exports.every(({ isDefault }) => isDefault) &&
      !changingUsers.get(name)?.has(part.part),
  );
  for (const { product: name, part } of boardsOnly)
    console.log(
      `  ${name}/${part.part} has no named piece, nothing to import: only when a user note asks to reuse it, run ` +
        `edit --product ${name} --part ${part.part} and apply the note "give it inputs for use on <page or parent>"; ` +
        'the user merges the edit; never a sub-sketch.',
    );
  return true;
}

/**
 * The user parts of every shared part with an open change: they take the change through their import, so no edit of
 * them is invited while it is open.
 * @param {string} designRoot
 * @param {string} product
 * @param {string | undefined} ownPart
 */
function changeUsersOf(designRoot, product, ownPart) {
  const changing = new Set(ownPart ? [ownPart] : []);
  for (const { part } of mergedNamesOf(designRoot, product))
    if (openPartNotesOf(designRoot, product, part).length) changing.add(part);
  for (const sketch of subdirectories(join(designRoot, product, 'sketches'))) {
    const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
    const part = existsSync(file) ? /** @type {SketchJson} */ (readJson(file)).change?.part : undefined;
    if (part) changing.add(part);
  }
  if (!changing.size) return new Set();
  const usersByPart = mergedPartUsersOf(designRoot, product);
  return new Set([...changing].flatMap((part) => usersByPart.get(part) ?? []));
}

/**
 * @param {string} designRoot
 * @param {string} product
 */
function piecedPartsOf(designRoot, product) {
  const parts = mergedPartsOf(designRoot, product);
  return parts.filter((part) => writeNamedPiece(product, part)).length ? mergedPartsOf(designRoot, product) : parts;
}

/**
 * @param {WorkOptions} options
 * @returns {{ sdkDesign: string; sketches: string[] } | null}
 */
function sdkSketchesFor({ designRoot, product, project }) {
  const sdkRoot = sdkRootOf();
  if (!sdkRoot || product === SDK_PRODUCT) return null;
  const sdkDesign = designRootOf(sdkRoot);
  const projectRoot = resolve(project ?? process.cwd());
  const sketches = subdirectories(join(sdkDesign, SDK_PRODUCT, 'sketches')).filter((sketch) => {
    const file = join(sketchDirOf(sdkDesign, SDK_PRODUCT, sketch), 'sketch.json');
    const sdkFor = existsSync(file) ? /** @type {SketchJson} */ (readJson(file)).sdkFor : undefined;
    return (
      !!sdkFor &&
      isSameProject(sdkFor.project, projectRoot) &&
      (product ? sdkFor.product === product : existsSync(join(designRoot, sdkFor.product)))
    );
  });
  return { sdkDesign, sketches };
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} part
 * @param {NonNullable<SketchJson['sdkMerged']>} sdkMerged
 */
const sdkMergedTextOf = (designRoot, product, part, sdkMerged) => {
  const sdkRoot = sdkRootOf();
  const file = sdkRoot && join(designRootOf(sdkRoot), SDK_PRODUCT, SDK_MERGED_DIR, sdkMerged.target, DIRECTION_ENTRY);
  const importLine = file && sdkImportLineOf(file, sdkMerged.target);
  const name = sdkMerged.target.split('/')[1] ?? '';
  const used = sdkComponentsOf(designRoot, product, part).find((entry) => entry.name === name);
  const partFile = join(designRoot, product, part, DIRECTION_ENTRY);
  const tag = existsSync(partFile) ? sdkUsageTagOf(readFileSync(partFile, 'utf8'), name) : null;
  const usage = importLine?.startsWith('import {')
    ? (used?.className ? ` in place of ${used.className}` : '') +
      (tag ? `; keep the markup of ${part}: ${tag}` : '') +
      (used?.inputs.length ? ` (inputs ${used.inputs.join(', ')})` : '')
    : '';
  return (
    `The SDK change ${SDK_PRODUCT}/${sdkMerged.sketch} is merged as merged-v2 ${sdkMerged.target}` +
    (file ? ` in ${file}` : '') +
    (importLine ? `; the after direction uses it with ${importLine}${usage}` : '')
  );
};

/**
 * @param {string} designRoot
 * @param {string} owner
 * @param {string} part
 * @param {string} note
 */
function rebuildStepOf(designRoot, owner, part, note) {
  const state = rebuildStateOf(designRoot, owner, note);
  const command = `rebuild --product ${owner} --part ${part} --note ${note}`;
  if (state.kind === 'published') {
    const next = `rebuild-round --product ${owner} --part ${part} --note ${note}`;
    return {
      next,
      detail:
        `Its rebuild is published as revision ${state.revision} (${state.file}). ` +
        `Start round 1 on it: run ${agentCommand} ${next}.`,
    };
  }
  if (state.kind === 'draft') {
    const next = `${command} --publish ${shellArgumentOf(state.map)}`;
    return {
      next,
      detail:
        `Its rebuild draft is in ${state.dir}: finish the after board and map every old case in ${state.map}, ` +
        `then run ${agentCommand} ${command} --publish ${state.map}.`,
    };
  }

  return {
    next: command,
    detail: `First rebuild the part after its real inputs, before round 1: run ${agentCommand} ${command}.`,
  };
}

/** @param {{ designRoot: string; product: string; part?: string; note?: string; publish?: string }} options */
async function rebuildPart({ designRoot, product, part, note, publish }) {
  if (!part || !/^[\w.-]+\/[\w.-]+$/u.test(part)) throw new Error('--part needs <layer>/<name>.');
  requireName('note', note);
  const id = /** @type {string} */ (note);
  const command = `${agentCommand} rebuild --product ${product} --part ${part} --note ${id}`;

  if (publish) {
    const result = publishRebuild(designRoot, product, part, id, resolve(publish));
    if (!result.ok) {
      for (const problem of result.problems) console.log(`- ${problem}`);
      throw new Error(
        `The rebuild map has ${result.problems.length} problem(s): fix them and run ${command} --publish ${publish} again.`,
      );
    }
    const { revision, cases, consumer } = result.rebuild;
    console.log(
      `Published revision ${revision} of the rebuild of ${product}/${part} in ${result.file}: ` +
        `${cases.length} old cases mapped.`,
    );
    const verdicts = await rebuildVerdictsOf(
      designRootOf(consumer.project),
      { owner: product, part, consumer: consumer.product },
      revision,
      cases.map(({ id }) => id),
    );
    if (writeRebuildVerdicts(designRoot, product, id, revision, verdicts)) {
      const entries = Object.values(verdicts);
      const count = (/** @type {string} */ verdict) => entries.filter((entry) => entry.verdict === verdict).length;
      const reasons = [...new Set(entries.flatMap(({ reason }) => (reason ? [reason] : [])))];
      console.log(
        `Studio compared every pair: ${count('unchanged')} unchanged, ${count('changed')} changed, ` +
          `${count('unknown')} unknown${reasons.length ? ` (${reasons.slice(0, 3).join('; ')})` : ''}. ` +
          'The user sees them before round 1; no verdict blocks a step.',
      );
    }
    console.log(`Next: ${rebuildStepOf(designRoot, product, part, id).detail}`);
    return;
  }

  const draft = beginRebuild(sdkRootOf(), designRoot, product, part, id);
  console.log(
    `Rebuild draft of ${product}/${part} in ${draft.dir}; the old board is copied to ${join(draft.dir, 'before')}.`,
  );
  console.log(`Old inputs over ${draft.inventory.cases.length} cases: ${draft.inputValues.join('; ')}.`);
  console.log(
    `Draw the after board in ${draft.after}: the base form is one input(), every other real input is a switch ` +
      'for each base form (export const switches), and the colour comes from the theme, never from an input. ' +
      "An interaction() input gets each case's interaction: force it with forceInteraction(markup, interaction) " +
      'from @design-system, or Studio cannot compare that case. ' +
      `Themes: surface ${draft.inventory.themes.surface.join(', ') || 'none'}; color ${draft.inventory.themes.color.join(', ') || 'none'}.`,
  );
  console.log(
    `Map every old case in ${draft.map}: inputs of the after board, the interaction and the theme ` +
      '({ surface, color }, null = default). Keep every old case; a split into a new part waits.',
  );
  console.log(`Next: run ${command} --publish ${draft.map}.`);
}

/** @param {{ designRoot: string; product: string; part?: string; note?: string }} options */
function startRound1({ designRoot, product, part, note }) {
  if (!part || !/^[\w.-]+\/[\w.-]+$/u.test(part)) throw new Error('--part needs <layer>/<name>.');
  requireName('note', note);
  const { sketch, sketchDir, json, revision, text } = startRebuildRound(
    designRoot,
    product,
    part,
    /** @type {string} */ (note),
  );
  const scope = /** @type {NonNullable<SketchJson['scope']>} */ (json.scope);
  const { surface, color } = scope.theme;
  console.log(
    `Created round 1 ${product}/${sketch} on revision ${revision} of the rebuild of ${part}: ` +
      `directions a, b and c in ${sketchDir} start as its after board.`,
  );
  console.log(
    `Base forms (${scope.forms.length}), each distinct set of inputs and theme the rebuild maps an old case to:`,
  );
  for (const line of baseFormLinesOf(scope)) console.log(line);
  console.log(
    `Scope: case ${scope.caseId} in theme surface ${surface ?? 'default'}, color ${color ?? 'default'}; ` +
      `the note touches ${scope.touches.join(', ')}.`,
  );
  console.log(
    `Next: draw a, b and c as clearly different ways to apply the note ${JSON.stringify(text)} to every base form ` +
      'at that state; keep every input and switch of the after board. ' +
      `Then run for each: ${describeCommandOf(product, sketch)}; then run ready --product ${product} --sketch ${sketch}.`,
  );
}

/** @param {import('../server/sketch-actions.mts').SketchJson['scope']} scope */
const baseFormLinesOf = (scope) =>
  (scope?.forms ?? []).map(
    ({ inputs, caseId, theme }) =>
      `- ${JSON.stringify(inputs)} in surface ${theme.surface ?? 'default'}, color ${theme.color ?? 'default'} ` +
      `(case ${caseId})`,
  );

/**
 * @param {string} label
 * @param {string[]} keys
 * @param {string} asked
 * @param {string} part
 * @param {NonNullable<SketchJson['scope']>} scope
 */
const roundScopeTextOf = (label, keys, asked, part, scope) => {
  const state = scope.touches.find((touch) => touch.startsWith('interaction:'))?.slice('interaction:'.length) ?? 'rest';

  return (
    `Change ${label} mode three-directions: draw ${keys.join(', ')} as clearly different ways to apply the user's ` +
    `notes ${asked} to every base form at the state ${state} (each starts as the after board of the rebuild of ` +
    `${part}) and run describe for each. Base forms (${scope.forms.length}):\n${baseFormLinesOf(scope).join('\n')}\n` +
    `Draw each base form in the theme of its own case, not in the theme of the noted case ${scope.caseId}. `
  );
};

/** @param {WorkOptions} options */
function briefLinesOf({ designRoot, product }) {
  return (product ? [product] : subdirectories(designRoot)).flatMap((name) =>
    subdirectories(join(designRoot, name, 'sketches')).flatMap((sketch) => {
      const file = join(sketchDirOf(designRoot, name, sketch), 'sketch.json');
      if (!existsSync(file)) return [];
      const { brief, target } = /** @type {SketchJson} */ (readJson(file));
      if (!brief) return [];
      const widths = target?.startsWith('pages/')
        ? `; widths ${productWidthsLineOf(productWidthsOf(designRoot, name))}, draw every direction in each of them`
        : '';
      return [`Brief of ${name}/${sketch} (${target}) ${JSON.stringify(brief)}${widths}.`];
    }),
  );
}

/**
 * @param {WorkOptions} options
 * @returns {Promise<Map<string, WorkEntry>>}
 */
async function openWork(options) {
  const { designRoot, product } = options;
  const work = new Map();

  for (const name of product ? [product] : subdirectories(designRoot)) {
    for (const { part } of mergedNamesOf(designRoot, name)) {
      const notes = openPartNotesOf(designRoot, name, part);
      if (!notes.length) continue;

      const usedControls = buildsOnSdk(designRoot, name)
        ? sdkComponentsOf(designRoot, name, part).map(({ name: control }) => `et-${control}`)
        : [];

      for (const { id, note } of notes) {
        if (caseContextOf(note)) {
          const { next, detail } = rebuildStepOf(designRoot, name, part, id);
          work.set(`part note ${name} ${id}`, {
            next,
            detail: `Note on the merged part ${name}/${part} ${id} ${JSON.stringify(note.text)}${caseTextOf(note)}. ${detail}`,
          });
          continue;
        }
        const candidates = [...new Set([...namedControlsOf([note.text]), ...usedControls])];
        const next = `lookup --product ${name} ${[part, ...candidates].join(' ')}`;
        const sdkHint = sdkChangeHintOf(designRoot, name, part, [JSON.stringify(note.text)]);
        work.set(`part note ${name} ${id}`, {
          next,
          detail:
            `Note on the merged part ${name}/${part} ${id} ${JSON.stringify(note.text)}${caseTextOf(note)}: ` +
            `first run ${agentCommand} ${next}. ` +
            `Then run ${agentCommand} edit --product ${name} --part ${part} --way fix when the note says ` +
            'clearly what to change, or --way directions when it leaves the way open.' +
            (sdkHint ? `\nAfter edit: ${sdkHint}` : ''),
        });
      }
    }

    for (const { part, reason, at } of discardedChangesOf(designRoot, name))
      work.set(`discarded change ${name} ${part} ${at}`, {
        once: true,
        next: `lookup --product ${name} ${part}`,
        detail:
          `The user discarded the change of the merged part ${name}/${part}: ${JSON.stringify(reason)}. ` +
          'The part is unchanged. Do not redraw it; if the reason names a different change, ' +
          `run ${agentCommand} edit --product ${name} --part ${part} for it.`,
      });

    for (const sketch of subdirectories(join(designRoot, name, 'sketches')))
      await addSketchWork(work, { designRoot, product: name, sketch, verbose: options.verbose });
  }

  const sdk = sdkSketchesFor(options);
  if (sdk)
    for (const sketch of sdk.sketches)
      await addSketchWork(work, { designRoot: sdk.sdkDesign, product: SDK_PRODUCT, sketch, verbose: options.verbose });
  const consumes = (/** @type {string} */ name) => (product ? name === product : existsSync(join(designRoot, name)));
  for (const { id, note, consumer } of sdk
    ? sdkCaseNotesFor(sdk.sdkDesign, options.project ?? process.cwd(), consumes)
    : []) {
    const { next, detail } = rebuildStepOf(sdk?.sdkDesign ?? '', SDK_PRODUCT, note.part, id);
    work.set(`sdk part note ${id}`, {
      next,
      detail: `Note from ${consumer} on the SDK part ${SDK_PRODUCT}/${note.part} ${id} ${JSON.stringify(note.text)}${caseTextOf(note)}. ${detail}`,
    });
  }

  return work;
}

/**
 * @param {string} label
 * @param {string} target
 * @param {{ entry: string; importPath: string }} host
 * @param {{ name: string; selector: string | null } | null} piece
 */
function hostSwapTextOf(label, target, { entry, importPath }, piece) {
  return (
    `Sub-sketch ${label}: its parent draws it inline. In ${entry} replace the inline markup of ${target} with ` +
    `'${importPath}': ${PIECE_IMPORT_TEXT}` +
    (piece?.selector
      ? ` Here: \`import { ${piece.name} } from '${importPath}';\`, ${piece.name} in its imports, <${piece.selector} />.`
      : '') +
    ' Draw nothing else in the sub-sketch before that: wait hands out its work once the parent imports it.'
  );
}

/**
 * @param {string} label
 * @param {string} round
 * @param {string} dir
 * @param {SketchJson} json
 * @param {Record<string, string> | undefined} widths
 */
function combineTextOf(label, round, dir, json, widths) {
  const key = directionKeysOf(dir, json).find((candidate) => roundOf(json, candidate) === round);
  if (!widths || !key) return '';
  const picks = Object.entries(widths).map(([width, pick]) => `${width} from ${pick} (${join(dir, pick)})`);
  return (
    ` Combine ${label} ${round}: make direction ${key} from the user's picks per width, ${picks.join(', ')}; ` +
    `${key} starts as a copy of ${json.variantInfo?.[key]?.from}. ` +
    `Keep one page: draw ${key} for every width with container queries, and follow the notes.`
  );
}

/**
 * @param {string} label
 * @param {string} round
 * @param {string} dir
 * @param {SketchJson} json
 */
function combinedWorkOutTextOf(label, round, dir, json) {
  const key = json.direction?.variant;
  const from = key ? json.variantInfo?.[key]?.from : undefined;
  if (!combinesWidths(json) || json.mode !== 'work-out' || !key || !from || roundOf(json, key) !== round) return '';
  return ` Work out ${label} ${round}: draw only direction ${key}, a copy of the combined ${from}; draw no other direction.`;
}

/**
 * The adaptation of a ready sketch whose base changed under it: Studio rendered its cases again and some differ.
 * @param {string} label
 * @param {string} dir
 * @param {SketchJson} json
 */
function adaptTextOf(label, dir, json) {
  const recheck = json.recheck;
  if (json.status !== 'checking' || !recheck || recheck.adaptedAt) return '';
  if (!recheck.changed.length && !recheck.unresolved.length) return '';
  const key = mergedDirectionOf(dir, json);
  if (!key) return '';
  const cases = [
    ...(recheck.changed.length ? [`changed cases ${recheck.changed.join(', ')}`] : []),
    ...(recheck.unresolved.length ? [`cases that no longer render ${recheck.unresolved.join(', ')}`] : []),
  ].join('; ');
  const part = [...new Set(checkedPartsOf(json).map((checked) => checked.part))].join(' and ');
  const change = mergedChangeTextOf(dir, json);
  return (
    `Base changed ${label}: ${part ? `the user merged a change of ${part}, which this sketch uses` : 'a merged part this sketch uses changed'}; ` +
    `Studio rendered it again: ${cases}.${change ? `\n${change}\n` : ' '}Adapt direction ${key} in ${join(dir, key)} ` +
    `only where this change requires it, so these cases keep the look the user made ready, on the new base; touch no ` +
    `look the change does not touch. ${join(dir, `${key}.before`)} keeps the direction as it was ` +
    `(do not edit it): the user sees before and after per changed case. Then run ready --product ${label.split('/')[0]} ` +
    `--sketch ${label.split('/').slice(1).join('/')}.`
  );
}

/**
 * @param {Map<string, WorkEntry>} work
 * @param {{ designRoot: string, product: string, sketch: string, reason: string }} options
 */
function addOldLayoutWork(work, { designRoot, product, sketch, reason }) {
  const json = /** @type {SketchJson} */ (readJson(join(sketchDirOf(designRoot, product, sketch), 'sketch.json')));
  if (json.status === 'ready' || !json.target) return;

  const label = `${product}/${sketch}`;
  const notes = openNotesOf(designRoot, product, json);
  const request = json.roundRequest;
  const next = replaceOldLayoutCommandOf(designRoot, product, json.target);
  work.set(`old layout ${label} ${notes.map(({ id }) => id).join(' ')} ${request?.requestedAt ?? ''}`.trimEnd(), {
    next,
    detail:
      `${oldLayoutTextOf(label, reason)}` +
      (notes.length
        ? ` Open notes ${notes.map(({ id, note }) => `${id} ${JSON.stringify(note.text)}`).join(', ')}.`
        : '') +
      (request ? ` Round request ${lastRoundOf(json)} with notes ${request.comments.join(', ')}.` : '') +
      ` Next: run ${agentCommand} ${next}: it moves the old sketch to old-sketches/ and starts a sketch of ` +
      `${json.target} the user sees in Studio${notes.length ? ', carrying the open notes' : ''}.`,
  });
}

/**
 * @param {string} label
 * @param {string} reason
 */
const oldLayoutTextOf = (label, reason) =>
  `Sketch ${label} uses the old layout (${reason}): Studio does not show it and no round runs in it.`;

/**
 * @param {Map<string, WorkEntry>} work
 * @param {{ designRoot: string, product: string, sketch: string, verbose?: boolean, planned?: PlannedSketch }} options
 */
async function addSketchWork(work, { designRoot, product: name, sketch, verbose, planned }) {
  const dir = sketchDirOf(designRoot, name, sketch);
  const file = join(dir, 'sketch.json');
  const isPlanned = planned?.sketch === sketch;
  if (!isPlanned) {
    if (!existsSync(file)) return;
    const oldReason = oldLayoutReasonOf(dir);
    if (oldReason) return addOldLayoutWork(work, { designRoot, product: name, sketch, reason: oldReason });
    if (!isLayoutV2Sketch(dir)) return;
  }

  const json = isPlanned ? planned.json : /** @type {SketchJson} */ (readJson(file));
  const label = `${name}/${sketch}`;
  const known = new Set(work.keys());
  const containerText = changeContainerTextOf(json.change?.containers);
  const host = parentHostOf(designRoot, name, json);
  if (host && !host.importsChild) {
    work.set(`host ${label} ${host.entry}`, {
      detail: hostSwapTextOf(label, json.target ?? '', host, pieceOfDirection(dir, 'a')),
    });
    return;
  }
  const adaptText = adaptTextOf(label, dir, json);
  const ready = readyCommandOf(name, sketch);
  const describe = describeArgsOf(name, sketch, '"<key>"');
  if (adaptText) work.set(`adapt ${label} ${json.recheck?.checkedAt}`, { next: ready, detail: adaptText });
  const request = json.roundRequest;
  if (request) {
    const round = lastRoundOf(json);
    const keys = directionKeysOf(dir, json).filter((key) => roundOf(json, key) === round);
    const directions = keys.map((key) =>
      json.variantInfo?.[key]?.from ? `${key} from ${json.variantInfo[key].from}` : key,
    );
    const texts = new Map(notesOf(designRoot, name).map(({ id, note }) => [id, note.text]));
    const notes = request.comments.map((id) => `${id} ${JSON.stringify(texts.get(id) ?? '')}`);
    const addressed = `addressed --product ${name} --sketch ${sketch} --round ${round}`;
    const requested = notesOf(designRoot, name).filter(({ id }) => request.comments.includes(id));
    const moreDirections =
      json.mode === 'work-out' && keys.length < 3 && requested.some(({ note }) => note.sketch?.whole)
        ? `. When a note asks for more variants or options, first run ${agentCommand} round --product ${name} ` +
          `--sketch ${sketch} --directions: it widens ${round} to three directions for the user to pick from, never ` +
          'several options in one direction'
        : '';
    work.set(`round ${label} ${round} ${request.requestedAt}`, {
      own: request.by === 'agent',
      steps: [
        { text: `Fill the new directions: ${keys.map((key) => join(dir, key)).join(', ')}` },
        ...keys.map((key) => describeArgsOf(name, sketch, key)),
      ],
      next: addressed,
      detail:
        `Round request ${label} ${round} directions ${directions.join(', ')} notes ${notes.join(', ')}. ` +
        `Folders ${keys.map((key) => join(dir, key)).join(', ')}: fill the new directions; run for each: ` +
        `${describeCommandOf(name, sketch)}; then run ${addressed}` +
        (containerText ? `. ${containerText}` : '') +
        combineTextOf(label, round, dir, json, request.widths) +
        combinedWorkOutTextOf(label, round, dir, json) +
        moreDirections,
    });
  }

  const subParts =
    json.change && json.mode && json.status !== 'ready' ? subPartStepOf(designRoot, name, sketch, json) : null;
  const newCaseHome = await newCaseHomeTextOf(designRoot, name, sketch, json);
  for (const [key, entry] of subParts?.creates ?? []) work.set(key, entry);
  if (subParts?.waits.length) {
    work.set(`mode ${label} change waits ${subParts.waits.join(' ')}`, {
      detail:
        `Change ${label} mode ${json.mode} waits for its open sub-sketches ${subParts.waits.join(', ')}: the user merges ` +
        'each in Studio, alone, before the page is worked out. Until then change the page only where a sub-sketch line ' +
        'asks for its import.',
    });
  } else if (json.change && json.mode && json.status !== 'ready') {
    const keys = directionKeysOf(dir, json);
    const notes = new Map(notesOf(designRoot, name).map(({ id, note }) => [id, note.text]));
    const asked = json.change.notes.map((id) => JSON.stringify(notes.get(id) ?? '')).join(', ');
    const picked = json.mode === 'work-out' ? json.direction?.variant : undefined;
    const workKey = keys.find((key) => roundOf(json, key) === lastRoundOf(json)) ?? 'a';
    const workFrom = json.variantInfo?.[workKey]?.from;
    const importsMerged = subParts?.merged.length && !subParts.creates.length ? subParts.merged : [];
    const pageAxes = json.mode === 'work-out' ? pageAxesTextOf(json) : '';
    work.set(
      `mode ${label} ${json.mode}${picked ? ` ${picked}` : json.mode === 'work-out' && workKey !== 'a' ? ` ${workKey}` : ''}${json.sdkMerged ? ` sdk ${json.sdkMerged.at}` : ''}` +
        (importsMerged.length ? ` sub-parts ${importsMerged.join(' ')}` : '') +
        (pageAxes && json.axes ? ` axes ${json.axes.rows} ${json.axes.columns ?? ''}`.trimEnd() : ''),
      {
        next: json.waitsFor || request ? undefined : json.mode === 'work-out' ? ready : describe,
        detail:
          (json.mode === 'work-out' ? `${finishTextOf(name, sketch)} ` : '') +
          (picked
            ? `Change ${label} mode work-out: the user picked direction ${picked}: work out only direction ${picked} ` +
              `in ${join(dir, picked)}${asked ? ` for the user's notes ${asked}` : ''}; draw no other direction. `
            : json.mode === 'work-out'
              ? `Change ${label} mode work-out: ${asked ? `apply the user's notes ${asked} to` : 'work out'} ` +
                `direction ${workKey} in ${join(dir, workKey)} ` +
                (workFrom
                  ? `(${workKey} starts as a copy of ${workFrom}). `
                  : `(${workKey} starts as the merged ${json.change.part}). `)
              : json.scope
                ? roundScopeTextOf(label, keys, asked, json.change.part, json.scope)
                : `Change ${label} mode three-directions: draw ${keys.filter((key) => roundOf(json, key) === lastRoundOf(json)).join(', ')} as clearly different ` +
                  `${asked ? `ways to apply the user's notes ${asked}` : 'ways to change it'} ` +
                  `(each starts as the merged ${json.change.part}) and run describe for each. `) +
          (containerText ? `${containerText} ` : '') +
          `Keep every input and switch the part has. ${asked ? `${newControlTextOf(name, [asked])} ` : ''}${NEW_STATE_SWITCH_TEXT} ` +
          `${json.mode === 'work-out' ? `${INTERACTION_STATES_TEXT} ` : ''}` +
          `${newCaseHome ? `${newCaseHome} ` : ''}${pageAxes ? `${pageAxes} ` : ''}Studio ` +
          'shows the merged part before and the direction after side by side, and on ready lists only the ' +
          `switch cases whose render changes. ${readyStepOf(dir, json, name, sketch)}` +
          (json.waitsFor
            ? ` It waits for the SDK change ${json.waitsFor.product}/${json.waitsFor.sketch}: the user merges it first.`
            : json.sdkMerged
              ? ` ${sdkMergedTextOf(designRoot, name, json.change.part, json.sdkMerged)}: draw the after state with it.`
              : sdkChangeHintOf(designRoot, name, json.change.part, asked ? [asked] : [])
                ? `\n${sdkChangeHintOf(designRoot, name, json.change.part, asked ? [asked] : [])}.`
                : '') +
          (importsMerged.length ? `\n${subPartImportsTextOf(designRoot, name, importsMerged)}` : '') +
          (json.mode === 'work-out' ? clickTargetTextOf(join(dir, workKey, DIRECTION_ENTRY)) : ''),
      },
    );
  } else if (json.change && json.sdkMerged && json.status !== 'ready') {
    work.set(`sdk merged ${label} ${json.sdkMerged.at}`, {
      detail:
        `Change ${label}: ${sdkMergedTextOf(designRoot, name, json.change.part, json.sdkMerged)}. The user now ` +
        'chooses in Studio how the change goes on; keep wait running, it hands out the choice.',
    });
  } else if (json.mode === 'work-out' && combinesWidths(json) && json.status !== 'ready') {
    const picked = json.direction?.variant ?? 'a';
    work.set(`mode ${label} combined work-out ${picked}`, {
      next: request ? undefined : ready,
      detail:
        `${finishTextOf(name, sketch)} Page ${label} mode work-out: work out only the combined direction ${picked} in ${join(dir, picked)}, ` +
        'one page for every width with container queries; draw no other direction. ' +
        `${INTERACTION_STATES_TEXT} ` +
        readyStepOf(dir, json, name, sketch),
    });
  } else if (json.mode === 'work-out' && !json.parent && json.status !== 'ready') {
    const openChildren = openChildrenOf(designRoot, name, sketch, planned);
    const picked = json.direction?.variant ?? 'a';
    const ownPart = json.target?.split('@')[0];
    const imports =
      verbose && !openChildren.length
        ? piecedPartsOf(designRoot, name)
            .filter(({ part }) => part !== ownPart)
            .flatMap((part) => {
              const pieces = part.exports.filter(({ isDefault }) => !isDefault);
              return pieces.length
                ? pieces.map((partExport) => `${part.part} ${partExport.name}: ${importLineOf(part, partExport)}`)
                : [
                    `${part.part}: a board only, no piece to import; if the parent draws it, keep that drawing and ` +
                      'open no edit of it: only a user note asks for one; never a sub-sketch',
                  ];
            })
        : [];
    if (openChildren.length)
      work.set(`mode ${label} parent waits ${openChildren.join(' ')}`, {
        detail:
          `Parent ${label} mode work-out waits for its open sub-sketches ${openChildren.join(', ')}: ` +
          'the user merges each in Studio before the parent is worked out.',
      });
    else
      work.set(`mode ${label} parent work-out`, {
        next: request ? undefined : ready,
        detail:
          `${finishTextOf(name, sketch)} Parent ${label} mode work-out: every sub-sketch is ${json.discarded?.length ? 'merged or discarded' : 'merged'}. Work out the picked direction ${picked} ` +
          `in ${join(dir, picked)}: replace each inline drawing of a merged part by an import of it, ` +
          'declare `export const switches` only for states the part itself has as inputs, never for a state ' +
          'of a part it imports (colour is never a switch); a part with no state of its own declares no ' +
          `switches. ${INTERACTION_STATES_TEXT} ${readyStepOf(dir, json, name, sketch)}` +
          (imports.length ? ` Merged parts:${imports.map((line) => `\n  ${line}`).join('')}` : ''),
      });
  } else if (json.mode && json.status !== 'ready') {
    const keys = directionKeysOf(dir, json);
    const target = json.target?.split('@')[0];
    const board = mergedPartsOf(designRoot, name).some(({ part }) => part === target);
    const start = board
      ? `it starts as the merged board of ${target}: keep its look`
      : 'it is already cut down to this part: keep it as is';
    const keep = keptPieceLineOf(dir);
    work.set(`mode ${label} ${json.mode}`, {
      next: request ? undefined : json.mode === 'work-out' ? ready : describe,
      detail:
        json.mode === 'work-out'
          ? `${finishTextOf(name, sketch)} Sub-sketch ${label} mode work-out: work out direction a in ${join(dir, 'a')} ` +
            `(${start}). Export the part as a named ` +
            'component class, the piece the parent imports; the default export is the board and shows the ' +
            'piece through its tag. Give the piece every state it can have as input()s, pass them through ' +
            'the board, and declare them next to the board as ' +
            `${SWITCHES_EXPORT_TEXT} ` +
            'Studio shows one switch per key; ready refuses while a combination fails to render. ' +
            `${INTERACTION_STATES_TEXT} ` +
            readyStepOf(dir, json, name, sketch)
          : `Sub-sketch ${label} mode three-directions: draw ${keys.filter((key) => key !== 'a').join(', ')} as clearly ` +
            `different directions, each in its folder in ${dir}, in the parent's look (each starts as a copy of a; ` +
            `leave a as it is, the parent's version to compare against: ${start})` +
            `${keep ? `; ${keep}` : ''}. ` +
            readyStepOf(dir, json, name, sketch),
    });
  }

  const picked = json.direction?.variant ?? '<key>';
  if (json.status !== 'ready')
    for (const { name: part, reason, at } of json.discarded ?? []) {
      const next =
        `describe --product ${name} --sketch ${sketch} --direction ${picked} ` +
        `--description "<the proposal, at most ${DESCRIPTION_MAX} characters>" ` +
        `--cost "<what building it takes, at most ${COST_MAX} characters>"`;
      work.set(`discarded ${label} ${part} ${at}`, {
        next,
        detail:
          `Discarded ${part} of ${label}: ${JSON.stringify(reason)}. If the reason keeps the part's job, name that ` +
          `job in a few words (for example: search), run ${agentCommand} lookup --product ${name} <job words> ` +
          'and propose the SDK control it finds; never a new part, a text link or plain text. If the reason drops ' +
          'the job, propose the parent without it. Before you draw, put the proposal where the user sees it in Studio: ' +
          'run this one command on its own, never chained with another command: ' +
          `${agentCommand} ${next}, both in the user's language. ` +
          'Then redraw the parent as proposed: change only what the discard touches and keep the rest of the ' +
          `picked direction ${picked} as it is.`,
      });
    }

  const awaited = awaitedBlocksOf(designRoot, name, sketch, json);
  if (json.direction && awaited && 'blocks' in awaited)
    for (const block of awaited.blocks) {
      const [layer, blockName = ''] = block.split('/');
      const next = `create --product ${name} --parent ${sketch} --layer ${layer} --name ${blockName}`;
      work.set(`pick ${label} ${json.direction.decidedAt} ${block}`, {
        next,
        detail:
          `The user picked direction ${json.direction.variant} of ${label}: the block ${block} has no merged part` +
          `${buildsOnSdk(designRoot, name) ? ' and no SDK hit' : ''}. Run ${agentCommand} create --product ${name} ` +
          `--parent ${sketch} --layer ${layer} --name ${blockName}: it draws the block from the markup of the picked ` +
          `direction ${json.direction.variant} (${join(dir, json.direction.variant)}).`,
      });
    }

  if (json.direction && awaited && 'unnamed' in awaited) {
    const picked = json.direction.variant;
    work.set(`pick ${label} ${json.direction.decidedAt}`, {
      next: `create --product ${name} --parent ${sketch} --layer "<elements|components>" --name "<block>"`,
      detail:
        `The user picked direction ${picked} of ${label}. Name the loose blocks of direction ${picked} ` +
        `(${join(dir, picked)}) and run ${agentCommand} create --product ${name} --parent ${sketch} ` +
        '--layer <elements|components> --name <block> for each; a block is an element or a component, never a page.',
    });
  }

  const open = openNotesOf(designRoot, name, json);
  const unpickedWidths = json.widthPicks
    ? productWidthsOf(designRoot, name)
        .map((width) => width.name)
        .filter((width) => !json.widthPicks?.[width])
    : [];
  if (open.length && !request && unpickedWidths.length) {
    work.set(`start ${label} ${open.map(({ id }) => id).join(' ')} widths ${unpickedWidths.join(' ')}`, {
      detail:
        `Round ${label} waits for the user: pick a direction for ${unpickedWidths.join(' and ')} in Studio; ` +
        'round refuses until every width has a pick. Tell the user, start no round.',
    });
  } else if (open.length && !request) {
    work.set(`start ${label} ${open.map(({ id }) => id).join(' ')}`, {
      detail:
        `Notes on ${label} collected: the user starts the round with "Neue Runde" in Studio. Run round yourself ` +
        'only when the user agrees to one in chat, with --note and their words; otherwise start no round and ' +
        'change no direction until wait reports the round request.',
    });
  }

  const roundKey = request && `round ${label} ${lastRoundOf(json)} ${request.requestedAt}`;
  const carriedHints = new Set();
  for (const { id, note } of open) {
    const hints =
      `${newControlTextOf(name, [note.text])} ${ownPartTextOf(name, sketch, id, Boolean(json.direction))}` +
      (newCaseHome ? ` ${newCaseHome}` : '');
    if (request?.comments.includes(id)) {
      carriedHints.add(hints);
      work.set(`note ${label} ${id}`, { detail: '' });
      continue;
    }
    const noted = note.sketch?.round ? '-' : (note.sketch?.variant ?? '-');
    const round = note.sketch?.round ?? roundOf(json, noted);
    const folders = (noted === '-' ? directionKeysOf(dir, json).filter((key) => roundOf(json, key) === round) : [noted])
      .map((key) => join(dir, key))
      .join(', ');
    const width = note.width ? ` at ${note.width}` : '';
    work.set(`note ${label} ${id}`, {
      detail:
        `Note ${label} ${round} ${id} direction ${noted}${width} folder ${folders} ${JSON.stringify(note.text)}. ` +
        hints,
    });
  }
  const roundEntry = roundKey && work.get(roundKey);
  if (roundEntry && carriedHints.size) roundEntry.detail += `. ${[...carriedHints].join(' ')}`;

  const ownWork = [...work.keys()].some((key) => !known.has(key));
  if (json.status === 'in progress' && !json.mode && !request && !json.direction && !json.change && !ownWork) {
    const stubs = directionKeysOf(dir, json).filter((key) => {
      const entry = join(dir, key, DIRECTION_ENTRY);
      return existsSync(entry) && readFileSync(entry, 'utf8').includes('template: ``');
    });
    work.set(`${UNREADY}${label}`, {
      next: undescribedKeysOf(dir, json).length ? describe : ready,
      detail:
        `Still open, Studio waits: ${label}: ` +
        (stubs.length
          ? `draw ${stubs.join(', ')} in ${dir}. ${readyStepOf(dir, json, name, sketch)}`
          : readyStepOf(dir, json, name, sketch).replace(/^Then r/u, 'R')),
    });
  }
}

/**
 * True when an open sketch of the product is the parent of the merged part or draws a tag named like it, so its
 * agent needs the part's import line.
 * @param {string} designRoot
 * @param {string} product
 * @param {string} part
 * @param {string | undefined} parent
 */
function openSketchUsesPart(designRoot, product, part, parent) {
  const leaf = part.split('/').pop() ?? part;
  const tag = new RegExp(`(?<![\\w-])${leaf}(?![\\w-])`, 'u');
  return openSketchesOf(designRoot, product).some(({ sketch, target }) => {
    if (parent && target === parent) return true;
    const dir = sketchDirOf(designRoot, product, sketch);
    const json = /** @type {SketchJson} */ (readJson(join(dir, 'sketch.json')));
    return directionKeysOf(dir, json).some((key) => {
      const entry = join(dir, key, DIRECTION_ENTRY);
      return existsSync(entry) && tag.test(readFileSync(entry, 'utf8'));
    });
  });
}

/**
 * One line per merged part of the product (every product without one), keyed by its merge time, so `wait` wakes on
 * a new merge or a re-merge.
 * @param {WorkOptions} options
 */
function mergesOf({ designRoot, product }) {
  return new Map(
    (product ? [product] : subdirectories(designRoot)).flatMap((name) =>
      mergedNamesOf(designRoot, name).map(({ part, variant, round, mergedAt, isTheme, parent }) => [
        `merged ${name} ${part} ${mergedAt ?? ''}`,
        {
          ...(isTheme ? { themeOf: name } : {}),
          ...(openSketchUsesPart(designRoot, name, part, parent)
            ? { next: `lookup --product ${name} ${part}` }
            : { own: true }),
          detail:
            `Merged ${name}/${part.replace('/', '-')}` +
            (variant ? ` from direction ${variant}${round ? ` (${round})` : ''}` : ''),
        },
      ]),
    ),
  );
}

/** @param {WorkOptions} options */
const allMergeIdsOf = (options) => new Set(mergesOf({ ...options, product: undefined }).keys());

/**
 * One work entry per merged part of the product with text under WCAG AA in the running Studio.
 * @param {string} designRoot
 * @param {string} product
 * @returns {Promise<WorkEntry[]>}
 */
async function contrastWorkOf(designRoot, product) {
  const { parts, unshown, missing } = await mergedContrastOf(designRoot, product);
  const failing = parts.map(({ part, hints }) => ({
    next: `edit --product ${product} --part ${part}`,
    detail: `Contrast after the colour change: ${product}/${part}: ${hints.join(' | ')}`,
  }));
  if (!missing && !unshown.length) return failing;

  const unchecked = missing ?? `Studio did not show ${unshown.join(', ')} within 30 s`;
  return [
    ...failing,
    {
      next: `contrast --product ${product}`,
      detail: `Contrast after the colour change of ${product} is unchecked: ${unchecked}. Check Studio runs and shows them, then run contrast.`,
    },
  ];
}

/**
 * The contrast work of every product a fresh theme merge in `work` changed the colours of.
 * @param {string} designRoot
 * @param {WorkEntry[]} work
 * @returns {Promise<WorkEntry[]>}
 */
async function themeMergeContrastOf(designRoot, work) {
  const products = [...new Set(work.flatMap(({ themeOf }) => (themeOf ? [themeOf] : [])))];
  const entries = [];
  for (const product of products) entries.push(...(await contrastWorkOf(designRoot, product)));
  return entries;
}

/** @param {WorkOptions} options @returns {Promise<WorkEntry[]>} */
async function placeholderEditsOf({ designRoot, product }) {
  const work = [];
  for (const name of product ? [product] : subdirectories(designRoot)) {
    const merged = mergedNamesOf(designRoot, name);
    if (!merged.some(({ isTheme }) => isTheme)) continue;

    for (const { part, file, isTheme } of merged) {
      if (isTheme || !existsSync(file)) continue;
      const placeholders = colourPlaceholdersOf(cssOf(readFileSync(file, 'utf8')).join('\n'));
      if (!placeholders.length) continue;

      const swaps = placeholders.map(({ token, label }) => `${token} → ${label}`).join(', ');
      const text = `Ersetze die neutralen Platzhalter durch die Farbrollen des Produkts (${swaps}).`;
      const sketch = openEditSketchOf(designRoot, name, part);
      if (sketch) {
        const json = /** @type {SketchJson} */ (readJson(join(sketchDirOf(designRoot, name, sketch), 'sketch.json')));
        const alreadyNoted = notesOf(designRoot, name).some(
          ({ id, note }) =>
            note.part === part &&
            note.text === text &&
            (json.change?.notes.includes(id) ||
              (note.sketch && note.sketch.target === json.target && note.sketch.createdAt === json.createdAt)),
        );
        if (alreadyNoted) continue;
        const result = writeNote({
          designRoot,
          product: name,
          sketch,
          text,
          on: { round: lastRoundOf(json) },
          write: writeFileMaking,
        });
        if (!result.ok) throw new Error(result.reason);
      } else {
        if (!openPartNotesOf(designRoot, name, part).some(({ note }) => note.text === text)) {
          const result = writePartNote({ designRoot, product: name, part, text, write: writeFileMaking });
          if (!result.ok) throw new Error(result.reason);
        }
        await editPart({ designRoot, product: name, part });
      }
      work.push({ detail: `Placeholders after the colour merge in ${name}/${part}: ${text}` });
    }
  }
  return work;
}

/**
 * Prints the merged parts of a product whose text falls under WCAG AA in the running Studio.
 * @param {{ designRoot: string; product: string }} options
 */
async function printContrast({ designRoot, product }) {
  const entries = await contrastWorkOf(designRoot, product);
  if (!entries.length) {
    console.log(`Every merged part of ${product} meets WCAG AA contrast.`);
    return;
  }
  for (const { next, detail } of entries) console.log(`${detail}\nNext: ${agentCommand} ${next}`);
  process.exitCode = 1;
}

/**
 * The merge lines of the product no earlier `wait` or `open` printed, marked as told.
 * @param {WorkOptions} options
 */
function unreportedMergesOf(options) {
  const all = allMergeIdsOf(options);
  const reported = reportedMergesOf(options.designRoot, all);
  const fresh = [...mergesOf(options)].filter(([id]) => !reported.has(id));
  recordReportedMerges(
    options.designRoot,
    fresh.map(([id]) => id),
    all,
  );
  return fresh;
}

/**
 * Workaround: on Linux, Node 24's `fs.watch(dir, { recursive: true })` reports the first atomic rename-over of a
 * file and none of the later ones (nodejs/node recursive watch gap), so every directory gets its own watcher.
 * Delete this once Node reports repeated renames of one file.
 * @param {string} root
 * @param {() => void} onChange
 * @param {(error: unknown) => void} onError
 */
function watchTree(root, onChange, onError) {
  /** @type {Map<string, import('node:fs').FSWatcher>} */
  const watchers = new Map();
  let closed = false;

  /** @param {string} dir */
  const drop = (dir) => {
    watchers.get(dir)?.close();
    watchers.delete(dir);
  };

  /** @param {string} dir */
  const add = (dir) => {
    if (closed || watchers.has(dir)) return;
    try {
      const watcher = watch(dir, () => {
        scan(dir);
        onChange();
      });
      watcher.on('error', (error) => {
        if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') onError(error);
        drop(dir);
      });
      watchers.set(dir, watcher);
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') onError(error);
      return;
    }
    scan(dir);
  };

  /** @param {string} dir */
  const scan = (dir) => {
    try {
      for (const entry of readdirSync(dir, { withFileTypes: true }))
        if (entry.isDirectory()) add(join(dir, entry.name));
    } catch {
      drop(dir);
    }
  };

  add(root);
  return {
    close() {
      closed = true;
      for (const watcher of watchers.values()) watcher.close();
    },
  };
}

/**
 * @param {WorkOptions & { timeout?: string }} options
 * @returns {Promise<Map<string, WorkEntry>>}
 */
async function waitForWork(options) {
  const timeout = options.timeout === undefined ? undefined : Number(options.timeout) * 1000;
  if (timeout !== undefined && !(timeout >= 1 && timeout <= 2_147_483_647)) {
    throw new Error('--timeout needs a positive number of seconds within the timer range.');
  }

  const reported = reportedMergesOf(options.designRoot, allMergeIdsOf(options));
  const workAndMerges = async () =>
    new Map([...(await openWork(options)), ...[...mergesOf(options)].filter(([id]) => !reported.has(id))]);
  return new Promise((resolveWait, reject) => {
    let done = false;
    let checking = false;
    let checkAgain = false;
    const sdkRoot = sdkRootOf();
    const sdkDesign = sdkRoot && options.product !== SDK_PRODUCT ? join(designRootOf(sdkRoot), SDK_PRODUCT) : null;
    const watchers = [
      options.designRoot,
      ...(sdkDesign && !sdkDesign.startsWith(options.designRoot) ? [sdkDesign] : []),
    ].map((root) => watchTree(root, check, (error) => finish(undefined, error)));
    const timer = timeout === undefined ? undefined : setTimeout(() => finish(), timeout);
    console.error('Waiting for new round requests or notes.');
    check();

    /**
     * @param {Map<string, WorkEntry>} [work]
     * @param {unknown} [error]
     */
    function finish(work = new Map(), error) {
      done = true;
      clearTimeout(timer);
      for (const watcher of watchers) watcher.close();
      if (error) reject(error);
      else resolveWait(work);
    }

    function check() {
      if (done) return;
      if (checking) {
        checkAgain = true;
        return;
      }
      checking = true;
      workAndMerges()
        .then(async (work) => {
          const told = toldWorkOf(options.designRoot);
          const untold = [...work].filter(([id]) => !told.has(id) && !id.startsWith(UNREADY));
          if (!untold.some(([, entry]) => !entry.own)) return;
          const still = await workAndMerges();
          const fresh = untold.filter(([id]) => still.has(id));
          if (!fresh.some(([, entry]) => !entry.own)) return;
          recordReportedMerges(
            options.designRoot,
            fresh.map(([id]) => id),
            allMergeIdsOf(options),
          );
          await recordToldWork(
            options,
            fresh.map(([id]) => id),
          );
          finish(new Map(fresh));
        })
        .catch((error) => {
          if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') finish(undefined, error);
        })
        .finally(() => {
          checking = false;
          if (!checkAgain) return;
          checkAgain = false;
          check();
        });
    }
  });
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} sketch
 */
function requireSketch(designRoot, product, sketch) {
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
    return `Next: finish round ${round} first: fill its directions; run for each: ${describeCommandOf(product, sketch)}; then run addressed --product ${product} --sketch ${sketch} --round ${round}.`;
  if (reason.includes('Richtung gibt es nicht'))
    return `Directions of ${product}/${sketch}: ${directionKeysOf(sketchDir, json).join(', ')}. Next: pass --from with them.`;
  if (reason.includes('Breite'))
    return `Next: the user picks a direction for each width in Studio; run wait --product ${product} until then.`;
  if (reason.includes('Notiz')) return 'Next: pass --note "<what the user asked for>".';
  return '';
}

/** @param {{ designRoot: string; product: string; sketch: string; from?: string; note?: string; directions?: boolean }} options */
function requestRound({ designRoot, product, sketch, from, note, directions }) {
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
    `Next: fill the new directions; ${keep ? `${keep}; ` : ''}run for each: ${describeCommandOf(product, sketch)}; then run addressed --product ${product} --sketch ${sketch} --round ${round}.`,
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
async function sortStepOf(designRoot, product, sketch, json) {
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
 * @param {import('../server/drawing-sort.mts').DrawingSort} sort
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
function pageAxesTextOf(json) {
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
async function newCaseHomeTextOf(designRoot, product, sketch, json) {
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
async function subPartSwitchesOf(designRoot, product, parent, target) {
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
function subPartStepOf(designRoot, product, sketch, json) {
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
function subPartImportsTextOf(designRoot, product, parts) {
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
async function sortLinesOf({ designRoot, product }) {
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
async function sortDrawingCommand({ designRoot, product, sketch, drawing, to }) {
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

/** @param {string} sketchDir @param {string} key */
function pieceOfDirection(sketchDir, key) {
  const file = join(sketchDir, key, DIRECTION_ENTRY);
  return existsSync(file) ? namedPieceIn(file) : null;
}

/**
 * The sub-sketch line that keeps direction a's named piece in every direction, read from a's file; null without one.
 * @param {string} sketchDir
 */
function keptPieceLineOf(sketchDir) {
  const piece = pieceOfDirection(sketchDir, 'a');
  return piece
    ? `keep \`export class ${piece.name}\` and its selector ${piece.selector} in every direction: the parent imports them`
    : null;
}

/** @param {AddressedOptions} options */
function markAddressed({ designRoot, product, sketch, note, round }) {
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

/** @typedef {{ designRoot: string; product: string; sketch: string; from?: string; to?: string }} CopyOptions */

/** @param {CopyOptions} options */
function copyDirection({ designRoot, product, sketch, from, to }) {
  const label = `${product}/${sketch}`;
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const file = join(sketchDir, 'sketch.json');
  if (!existsSync(file)) throw new Error(`Sketch ${label} does not exist.`);

  const json = /** @type {SketchJson} */ (readJson(file));
  const last = lastRoundOf(json);
  const open = directionKeysOf(sketchDir, json).filter((key) => roundOf(json, key) === last);
  if (!from || !open.includes(from))
    throw new Error(`--from needs a direction of ${label} round ${last}: ${open.join(', ')}.`);
  if (!isDrawn(sketchDir, from))
    throw new Error(`Direction ${from} of ${label} is empty: draw it first, then copy it.`);

  const targets = (to ?? '').split(',').filter(Boolean);
  const unknown = targets.filter((key) => key === from || !open.includes(key));
  if (!targets.length || unknown.length)
    throw new Error(
      `--to needs other directions of ${label} round ${last}: ${open.filter((key) => key !== from).join(', ')}.`,
    );
  const drawn = targets.filter((key) => isDrawn(sketchDir, key));
  if (drawn.length)
    throw new Error(`${drawn.join(', ')} of ${label} already drawn: copy only into empty directions, edit the rest.`);

  for (const key of targets) copyDirectionFiles({ sketchDir, source: from, key, write: writeFileMaking });
  console.log(`Copied ${from} to ${targets.join(', ')} in ${sketchDir}.`);
  console.log(`Next: change only what differs in ${targets.join(', ')}, then run describe for each direction.`);
}

/** @param {DescribeOptions} options */
async function describeDirection({ designRoot, product, sketch, direction, description, cost }) {
  const label = `${product}/${sketch}`;
  const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  if (!existsSync(file)) throw new Error(`Sketch ${label} does not exist.`);

  const json = /** @type {SketchJson} */ (readJson(file));
  const keys = directionKeysOf(dirname(file), json);
  if (!direction || !keys.includes(direction))
    throw new Error(`--direction needs a direction of ${label}: ${keys.join(', ')}.`);
  const text = describedText('description', description, DESCRIPTION_MAX);
  const effort = describedText('cost', cost, COST_MAX);

  const info = json.variantInfo?.[direction] ?? { round: roundOf(json, direction) };
  writeJson(file, {
    ...json,
    variantInfo: { ...json.variantInfo, [direction]: { ...info, description: text, cost: effort } },
  });

  console.log(`Described ${label} ${direction}.`);
  const { lines } = await cellPictureLinesOf(designRoot, product, sketch, [direction], { wait: DESCRIBE_PICTURE_WAIT });
  for (const { text } of lines) console.log(text);
  console.log('Next: describe the other directions of the round, or run wait or ready.');
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} sketch
 * @param {string[]} directions
 * @param {{ everyWidth?: boolean, wait?: number }} [options]
 */
async function cellPictureLinesOf(designRoot, product, sketch, directions, { everyWidth = false, wait } = {}) {
  const sketchFile = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  const json = existsSync(sketchFile) ? /** @type {SketchJson} */ (readJson(sketchFile)) : undefined;
  const studioDesignRoot = json?.sdkFor ? designRootOf(json.sdkFor.project) : designRoot;
  const widths = everyWidth && json?.target?.startsWith('pages/') ? productWidthsOf(designRoot, product) : [];
  const { pictures, unshown, missing } = await cellPicturesOf(
    designRoot,
    product,
    sketch,
    directions,
    studioDesignRoot,
    widths,
    wait,
  );

  const lines = [];
  for (const { direction, width, file, overflow } of pictures) {
    const cell = width ? `${direction} at ${width.name} ${width.width} x ${width.height}` : direction;
    lines.push({
      text: `Picture of cell ${cell} as Studio renders it now: ${file}. Open it and check it shows your description.`,
      picture: true,
    });
    if (width && overflow.length)
      lines.push({ text: `Overflow in cell ${cell}: ${overflow.join('; ')}, wider than the ${width.width}px frame.` });
  }
  for (const { direction, width, reason } of unshown) {
    const cell = width ? `${direction} at ${width.name} ${width.width} x ${width.height}` : direction;
    lines.push({ text: `No picture of cell ${cell}: ${reason}. Check it in Studio, then run ready again.` });
  }
  if (missing) lines.push({ text: `No picture of the cell: ${missing}.` });

  return { pictures, lines };
}

/**
 * @param {string} product
 * @param {string} sketch
 * @param {import('../server/cell-picture.mts').CellPicture[]} pictures
 */
function startContactSheets(product, sketch, pictures) {
  const first = pictures[0];
  if (!first) return null;
  const labelled = pictures.map(({ direction, width, file }) => ({
    label: width ? `${direction} ${width.name} ${width.width}` : direction,
    file,
  }));
  const prefix = join(dirname(first.file), `${product}-${sketch}`);
  const shownFile = shownFileOf(prefix);
  const shownBefore = existsSync(shownFile) ? readFileSync(shownFile) : null;
  const sheets = contactSheetsOf(labelled, prefix);
  sheets.catch(() => undefined);
  return {
    sheets,
    labels: labelled.map(({ label }) => label),
    unseen: async () => {
      await sheets.catch(() => undefined);
      if (shownBefore) writeFileSync(shownFile, shownBefore);
      else rmSync(shownFile, { force: true });
    },
  };
}

/** @param {ReturnType<typeof startContactSheets>} started */
async function printSheets(started) {
  if (!started) return { sheets: 0, covered: false };
  try {
    const sheets = await started.sheets;
    for (const [index, { file, labels }] of sheets.entries())
      console.log(`Contact sheet ${index + 1} of ${sheets.length} (${labels.join(', ')}): ${file}`);
    const onSheets = new Set(sheets.flatMap(({ labels }) => labels));
    const unchanged = started.labels.filter((label) => !onSheets.has(label));
    if (unchanged.length)
      console.log(`No new contact sheet for cells unchanged since their last sheet: ${unchanged.join(', ')}.`);
    return { sheets: sheets.length, covered: true };
  } catch (error) {
    console.log(`No contact sheet: ${error instanceof Error ? error.message.split('\n')[0] : error}.`);
    return { sheets: 0, covered: false };
  }
}

/**
 * @param {string} option
 * @param {string | undefined} value
 * @param {number} max
 */
function describedText(option, value, max) {
  const text = value?.trim() ?? '';
  if (!text || text.length > max || /[\r\n]/u.test(text))
    throw new Error(`--${option} needs one short line of text (at most ${max} characters).`);
  return text;
}

/**
 * @param {string} sketchDir
 * @param {string} product
 * @param {string} sketch
 */
function requireDescriptions(sketchDir, product, sketch) {
  const file = join(sketchDir, 'sketch.json');
  if (!existsSync(file)) return;

  const missing = undescribedKeysOf(sketchDir, /** @type {SketchJson} */ (readJson(file)));
  if (!missing.length) return;

  throw new Error(
    `Direction ${missing.join(', ')} has no description and cost. Run for each: ${describeCommandOf(product, sketch)}.`,
  );
}

/**
 * @param {string} sketchDir
 * @param {SketchJson} json
 */
function undescribedKeysOf(sketchDir, json) {
  return readyKeysOf(sketchDir, json).filter((key) => {
    const info = json.variantInfo?.[key];
    return !(info?.description && info.cost);
  });
}

/**
 * @param {string} product
 * @param {string} sketch
 */
function describeCommandOf(product, sketch) {
  return `${describeArgsOf(product, sketch, '<key>')}, both in the user's language`;
}

/** @param {string} product @param {string} sketch @param {string} key */
const describeArgsOf = (product, sketch, key) =>
  `describe --product ${product} --sketch ${sketch} --direction ${key} ` +
  '--description "<one sentence: the idea>" --cost "<what building it takes>"';

/** @param {string} product @param {string} sketch */
const readyCommandOf = (product, sketch) => `ready --product ${product} --sketch ${sketch}`;

/**
 * @param {string} sketchDir
 * @param {SketchJson} json
 * @param {string} product
 * @param {string} sketch
 */
function readyStepOf(sketchDir, json, product, sketch) {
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
function productsOf(designRoot) {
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
function onlyProductOf(designRoot) {
  const products = productsOf(designRoot);
  const [only] = products;
  if (only && products.length === 1) return only;
  throw new Error(
    `lookup needs --product: ${designRoot} has ${products.length ? `the products ${products.join(', ')}` : 'no product'}.`,
  );
}

/**
 * @param {string} product
 * @param {string} sketch
 */
function finishTextOf(product, sketch) {
  return `Finish with ${readyCommandOf(product, sketch)} (Studio waits on it).`;
}

/**
 * @param {Map<string, WorkEntry>} work
 * @param {Map<string, WorkEntry>} [shown]
 */
function stillOpenWorkOf(work, shown = new Map()) {
  return [...work]
    .filter(([key, { next }]) => next && !shown.has(key))
    .flatMap(([key, { next, detail }]) => {
      if (key.startsWith(UNREADY)) return [{ next, detail }];
      const [, product, sketch] = /^mode ([^/\s]+)\/(\S+) (?:combined |parent )?work-out(?: |$)/u.exec(key) ?? [];
      return product && sketch
        ? [{ next, detail: `Still open, Studio waits: ${product}/${sketch}: run ${next} when done.` }]
        : [];
    });
}

/**
 * @param {object} output
 * @param {WorkOptions} output.options
 * @param {WorkEntry[]} output.work
 * @param {WorkEntry[]} [output.stillOpen]
 * @param {boolean} [output.timedOut]
 * @param {boolean} [output.waiting]
 */
async function printWork({ options, work, stillOpen = [], timedOut = false, waiting = false }) {
  const steps = [...work, ...stillOpen].flatMap(({ steps = [], next }) => (next ? [...steps, next] : steps));
  const commands = [...new Map(steps.map((step) => [typeof step === 'string' ? step : step.text, step])).values()];
  const project = options.project && resolve(options.project);
  const projectArg =
    project && project !== projectRootAbove(process.cwd()) ? ` --project ${shellArgumentOf(project)}` : '';
  if (commands.length) console.log('Do now:');
  for (const [index, command] of commands.entries())
    console.log(
      typeof command === 'string'
        ? `${index + 1}. ${agentCommand} ${command}${projectArg}`
        : `${index + 1}. ${command.text}`,
    );
  console.log('Then: re-arm wait in the background');

  const quiet = waiting && !options.verbose;
  const toldLines = quiet ? reportedLinesOf(options.designRoot) : new Set();
  const currentLines = new Set();
  let skipped = 0;
  const isNew = (/** @type {string} */ text) => {
    const id = createHash('sha1').update(text).digest('hex').slice(0, 16);
    const fresh = !currentLines.has(id) && !toldLines.has(id);
    currentLines.add(id);
    if (!fresh) skipped++;
    return fresh;
  };
  const printOnce = (/** @type {string} */ text) => {
    if (!quiet || isNew(text)) console.log(text);
  };
  const printDetail = (/** @type {string} */ detail) => {
    if (!waiting) {
      console.log(detail);
      return;
    }
    let text = detail;
    for (const paragraph of [INTERACTION_STATES_TEXT, CONTAINER_QUERY_TEXT])
      if (text.includes(paragraph) && !isNew(paragraph))
        text = text.replaceAll(text === paragraph ? paragraph : ` ${paragraph}`, '').replaceAll(paragraph, '');
    if (text) console.log(text);
  };
  for (const { detail } of stillOpen) if (!quiet || isNew(detail)) printDetail(detail);
  for (const { detail } of work) if (detail) printDetail(detail);
  if (!work.length) console.log(timedOut ? 'Timed out waiting for new work.' : 'No open round requests or notes.');
  else printMergedParts(options.designRoot, options.product, { verbose: options.verbose ?? false });
  for (const line of briefLinesOf(options)) printOnce(line);
  for (const line of await sortLinesOf(options)) console.log(line);
  for (const line of missingLinesOf({ ...options, verbose: !waiting || (options.verbose ?? false), waiting }))
    if (!quiet || isNew(line)) printDetail(line);
  if (waiting) {
    const { designRoot, product } = options;
    for (const name of product ? [product] : subdirectories(designRoot))
      if (!productThemeEntriesOf(designRoot, name).length) printOnce(`${name}: ${colourPlaceholderGuidance}`);
  }
  if (!quiet) return;
  recordReportedLines(options.designRoot, currentLines);
  if (skipped) console.log(`${skipped} hints as before (brief, rules, open work): wait --verbose prints them again.`);
}

/**
 * Stores the blocks of a page, the parts the user's pick turns into sub-sketches. A pages sketch made by create names them
 * at its first ready; `none` records a page without blocks.
 * @param {string} sketchDir
 * @param {string} product
 * @param {string} sketch
 * @param {string | undefined} blocks
 */
function recordBlocks(sketchDir, product, sketch, blocks) {
  const file = join(sketchDir, 'sketch.json');
  if (!existsSync(file)) return;
  const json = /** @type {SketchJson} */ (readJson(file));
  if (blocks === undefined) return;
  const names = blocks === 'none' ? [] : blocks.split(',');
  for (const block of names) {
    const [layer = '', name = '', ...rest] = block.split('/');
    if (!layers.includes(layer) || !name || rest.length || !isFolderName(name))
      throw new Error(`--blocks needs <layer>/<name> entries separated by commas, or none: got ${block}.`);
  }
  if (new Set(names).size !== names.length) throw new Error('--blocks names a block twice.');
  writeJson(file, { ...json, blocks: names });
}

/**
 * @param {string} sketchFile
 * @param {string} studioDesignRoot
 * @param {string} product
 * @param {string} sketch
 */
async function recordUnchangedUsers(sketchFile, studioDesignRoot, product, sketch) {
  const json = /** @type {SketchJson} */ (readJson(sketchFile));
  delete json.unchangedUsers;
  writeJson(sketchFile, json);
  const unchanged = await unchangedUsersOf(studioDesignRoot, product, sketch);
  if (!unchanged?.length) return;
  writeJson(sketchFile, { .../** @type {SketchJson} */ (readJson(sketchFile)), unchangedUsers: unchanged });
  console.log(`Studio folds ${unchanged.length} users that look the same before and after: ${unchanged.join(', ')}.`);
}

/** @param {ReadyOptions} options */
async function markSketchReady({ designRoot, project, product, sketch, blocks, verbose }) {
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  requireDescriptions(sketchDir, product, sketch);
  recordBlocks(sketchDir, product, sketch, blocks);
  const compileErrorOf = (/** @type {string} */ direction) => {
    const entry = join(sketchDir, direction, DIRECTION_ENTRY);

    if (!existsSync(entry)) return null;

    return transformAngularFileSync(readFileSync(entry, 'utf8'), entry).errors[0]?.message ?? null;
  };
  const sketchFile = join(sketchDir, 'sketch.json');
  const json = /** @type {SketchJson | null} */ (existsSync(sketchFile) ? readJson(sketchFile) : null);
  const checkedFiles = json
    ? readyKeysOf(sketchDir, json)
        .map((key) => join(sketchDir, key, DIRECTION_ENTRY))
        .filter((entry) => existsSync(entry))
    : [];
  const isChecked = (/** @type {string[]} */ files) =>
    files.length === checkedFiles.length && files.every((file, index) => file === checkedFiles[index]);
  const startedTemplateCheck = checkedFiles.length ? startTemplateCheckOf(checkedFiles) : null;
  const collectStartedTypeErrors = checkedFiles.length ? startTypeErrorsOf(checkedFiles) : null;
  const picturedAt = Date.now();
  const { pictures, lines } = json
    ? await cellPictureLinesOf(designRoot, product, sketch, readyKeysOf(sketchDir, json), { everyWidth: true })
    : { pictures: [], lines: [] };
  const themeProject = json?.sdkFor?.project ?? project ?? process.cwd();
  const sheets = startContactSheets(product, sketch, pictures);
  const templateCheck = await startedTemplateCheck;
  // Last await before markReady: the theme import queues node's MODULE_TYPELESS_PACKAGE_JSON warning, and any later
  // await lets it print ahead of ready's refusal on stderr.
  const themeVars = await themeVarsOf(themeCssModuleOf(resolve(themeProject), workspaceRoot));
  const result = markReady({
    designRoot,
    product,
    sketch,
    verbose: verbose ?? false,
    compileErrorOf,
    layoutOf: (/** @type {string} */ direction) => layoutOf(designRoot, product, sketch, direction, picturedAt),
    switchFailuresOf: (/** @type {string} */ direction) =>
      switchFailuresOf(designRoot, product, sketch, direction, picturedAt),
    typeErrorsOf,
    startTypeErrorsOf: (/** @type {string[]} */ files) =>
      collectStartedTypeErrors && isChecked(files) ? collectStartedTypeErrors : startTypeErrorsOf(files),
    templateCheckOf: (/** @type {string[]} */ files) =>
      templateCheck && isChecked(files) ? templateCheck : templateCheckOf(files),
    themeVars,
    write: writeText,
  });

  if (!result.ok) {
    await sheets?.unseen();
    throw new Error(result.reason);
  }

  console.log(`Marked ${product}/${sketch} ready.`);
  if (json?.change?.part)
    await recordUnchangedUsers(
      sketchFile,
      json.sdkFor ? designRootOf(json.sdkFor.project) : designRoot,
      product,
      sketch,
    );
  console.log('Next: keep wait running in the background for notes on the ready sketch.');
  const printed = await printSheets(sheets);
  if (printed.sheets)
    console.log(
      'Open every contact sheet above and check each cell on it before you tell the user the sketch is ready.',
    );
  for (const { text, picture } of lines) if (verbose || !printed.covered || !picture) console.log(text);
  const knownHints = new Set(result.knownHints);
  for (const hint of result.hints) if (verbose || !knownHints.has(hint)) console.log(`Hinweis: ${hint}`);
  if (!verbose && knownHints.size) console.log(`${knownHints.size} bekannte Hinweise: ready --verbose`);
}

/** @param {string[]} argv */
async function main(argv) {
  const [command, ...args] = argv;
  if (!command || command === '--help' || args.includes('--help')) {
    console.log(help);
    return;
  }
  if (!Object.hasOwn(commandOptions, command)) throw new UsageError(`Unknown command ${command}.`);

  if (command === 'create' && args.some((arg) => /^--(sketch|target)(=|$)/u.test(arg))) {
    throw new UsageError(
      'create builds the sketch id itself: pass --layer <layer> and --name <name> instead of --sketch or --target.',
    );
  }

  const { values, positionals } = parseArgs({
    allowPositionals: command === 'lookup',
    args,
    options: Object.fromEntries(
      ['project', ...(commandOptions[command] ?? [])].map((name) => [
        name,
        {
          type:
            name === 'once' ||
            name === 'verbose' ||
            name === 'new-product' ||
            (command === 'round' && name === 'directions')
              ? 'boolean'
              : 'string',
        },
      ]),
    ),
  });
  const flags =
    /** @type {{ project?: string; product?: string; sketch?: string; parent?: string; once?: boolean; verbose?: boolean; "new-product"?: boolean }} */ (
      values
    );
  flags.project ??= projectRootAbove(process.cwd());
  if (flags.product && flags.sketch?.startsWith(`${flags.product}/`)) {
    flags.sketch = flags.sketch.slice(flags.product.length + 1);
  }
  if (flags.product && flags.parent?.startsWith(`${flags.product}/`)) {
    flags.parent = flags.parent.slice(flags.product.length + 1);
  }
  const sdkRoot = command === 'sdk-change' ? null : sdkRootOf();
  const options = {
    ...flags,
    designRoot: designRootOf(
      flags.product === SDK_PRODUCT && sdkRoot ? sdkRoot : resolve(flags.project ?? process.cwd()),
    ),
  };

  if (
    command === 'create' ||
    command === 'edit' ||
    command === 'font' ||
    command === 'sdk-change' ||
    command === 'use-element' ||
    command === 'drop-restyles' ||
    command === 'share-style' ||
    command === 'round' ||
    command === 'addressed' ||
    command === 'ready' ||
    command === 'describe' ||
    command === 'sort' ||
    command === 'rebuild' ||
    command === 'rebuild-round' ||
    command === 'contrast' ||
    flags.product !== undefined
  ) {
    requireName('product', flags.product);
  }
  if (flags.product && !existsSync(join(options.designRoot, flags.product))) {
    const configFile = join(options.designRoot, 'config.json');
    const products = productsOf(options.designRoot);
    if (!products.includes(flags.product)) {
      const start = products.length
        ? `create --new-product --product ${flags.product}`
        : `create --product ${flags.product}`;
      if (command !== 'create' || (products.length && !flags['new-product']))
        throw new Error(
          `No product ${flags.product} in ${options.designRoot}. Products: ${products.join(', ') || 'none'}. ` +
            `Use one of them, or start a new one only if the user asked for it: ${start}.`,
        );
      createProduct(options.designRoot, flags.product, configFile);
    }
  }
  if (['round', 'addressed', 'ready', 'describe', 'sort'].includes(command)) {
    requireName('sketch', flags.sketch);
    requireSketch(options.designRoot, flags.product ?? '', flags.sketch ?? '');
  }

  const before = OWN_WORK_COMMANDS.has(command) ? new Set((await openWork(options)).keys()) : null;
  switch (command) {
    case 'create':
      await createSketch(/** @type {CreateOptions} */ (options));
      break;
    case 'lookup': {
      if (!positionals.length) throw new UsageError('lookup needs at least one part name.');
      const { designRoot } = options;
      const product = options.product || onlyProductOf(designRoot);
      if (buildsOnSdk(designRoot, product) && !hasSdkComponents(designRoot))
        console.log('The project has no @ethlete/components installed.');
      /** @type {[string, ReturnType<typeof lookupPart>][]} */
      const looked = positionals.map((name) => [name, lookupPart(designRoot, product, name)]);
      const usersByPart = looked.some(([, found]) => 'part' in found)
        ? mergedPartUsersOf(designRoot, product)
        : new Map();
      for (const line of lookupOutputOf(looked, usersByPart)) console.log(line);
      break;
    }
    case 'open': {
      const work = await openWork(options);
      await recordToldWork(options, work.keys());
      await printWork({
        options,
        work: [...reportedWorkOf(work), ...unreportedMergesOf(options).map(([, entry]) => entry)],
        stillOpen: stillOpenWorkOf(work),
      });
      break;
    }
    case 'wait': {
      const placeholders = await placeholderEditsOf(options);
      if (flags.once) {
        const told = toldWorkOf(options.designRoot);
        const open = await openWork(options);
        await recordToldWork(options, open.keys());
        const untold = new Map([...open].filter(([key, { once }]) => !once || !told.has(key)));
        const fresh = [...reportedWorkOf(untold), ...unreportedMergesOf(options).map(([, entry]) => entry)];
        const work = [...fresh, ...placeholders, ...(await themeMergeContrastOf(options.designRoot, fresh))];
        const stillOpen = stillOpenWorkOf(open).filter((entry) => !work.includes(entry));
        await printWork({ options, work, stillOpen, waiting: true });
        if (!work.length) process.exitCode = 2;
        break;
      }
      if (placeholders.length) {
        const fresh = unreportedMergesOf(options).map(([, entry]) => entry);
        await printWork({
          options,
          work: [...fresh, ...placeholders, ...(await themeMergeContrastOf(options.designRoot, fresh))],
          stillOpen: stillOpenWorkOf(await openWork(options)),
          waiting: true,
        });
        break;
      }
      const work = await waitForWork(options);
      const newPlaceholders = work.size ? await placeholderEditsOf(options) : [];
      const contrast = await themeMergeContrastOf(options.designRoot, [...work.values()]);
      await printWork({
        options,
        work: [...work.values(), ...newPlaceholders, ...contrast],
        stillOpen: stillOpenWorkOf(await openWork(options), work),
        timedOut: !work.size,
        waiting: true,
      });
      if (!work.size) process.exitCode = 2;
      break;
    }
    case 'contrast':
      await printContrast(/** @type {{ designRoot: string; product: string }} */ (options));
      break;
    case 'round':
      requestRound(/** @type {Parameters<typeof requestRound>[0]} */ (options));
      break;
    case 'addressed':
      markAddressed(/** @type {AddressedOptions} */ (options));
      break;
    case 'sdk-change':
      await sdkChange(/** @type {SdkChangeOptions} */ (options));
      break;
    case 'edit':
      await editPart(/** @type {EditOptions} */ (options));
      break;
    case 'use-element':
      useElement(/** @type {{ designRoot: string; product: string; element?: string }} */ (options));
      break;
    case 'drop-restyles':
      dropRestyles(/** @type {{ designRoot: string; product: string }} */ (options));
      break;
    case 'share-style':
      shareStyle(/** @type {{ designRoot: string; product: string; selector?: string }} */ (options));
      break;
    case 'font': {
      const { family, weights, styles } = /** @type {{ family?: string; weights?: string; styles?: string }} */ (
        values
      );
      if (!family) throw new Error('font needs --family "<Family>".');
      const productDir = join(options.designRoot, flags.product ?? '');
      const written = await fetchFontsourceFamily({
        productDir,
        family,
        ...(weights ? { weights: weights.split(',').map(Number) } : {}),
        ...(styles ? { styles: styles.split(',') } : {}),
      });
      for (const file of written) console.log(`Wrote ${file}`);
      console.log(`Web fonts: ${fontFamiliesOf(productDir).join(', ')} (use them by family name in font-family).`);
      printUnusedFonts(options.designRoot, flags.product ?? '', family);
      break;
    }
    case 'copy':
      copyDirection(/** @type {CopyOptions} */ (options));
      break;
    case 'describe':
      await describeDirection(/** @type {DescribeOptions} */ (options));
      break;
    case 'ready':
      await markSketchReady(/** @type {ReadyOptions} */ (options));
      break;
    case 'sort':
      await sortDrawingCommand(/** @type {SortOptions} */ (options));
      break;
    case 'rebuild':
      await rebuildPart(/** @type {Parameters<typeof rebuildPart>[0]} */ (options));
      break;
    case 'rebuild-round':
      startRound1(/** @type {Parameters<typeof startRound1>[0]} */ (options));
      break;
  }
  if (before) {
    const after = await openWork(options);
    await recordToldWork(
      options,
      [...after.keys()].filter((key) => !before.has(key) && !key.startsWith('note ')),
    );
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  const parseError = error instanceof TypeError && String(Reflect.get(error, 'code')).startsWith('ERR_PARSE_ARGS');
  if (error instanceof UsageError || parseError) console.error('Next: run with --help to check the command.');
  process.exitCode = 1;
}
