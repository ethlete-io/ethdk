import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { designRootOf, SDK_PRODUCT, sdkRootOf } from '../server/sketch-actions.mts';
import { fetchFontsourceFamily, fontFamiliesOf } from '../server/product-fonts.mts';
import { reportedWorkOf as toldWorkOf } from '../server/reported-merges.mts';
import { discardedPartsOf, mergedPartUsersOf } from '../server/merged-parts.mts';
import { removeProductAssets } from '../server/product-assets.mts';
import { productTaskOf } from '../server/product-task.mts';
import { DESTINATION_USAGE } from '../server/drawing-destination.mts';
import { recordAgentSession } from '../server/agent-session.mts';
import { finishStepTimes, startStepTimes, stepTimesFileOf, timeStep } from '../server/step-times.mts';
import { formatViewLog, readViewLog, viewLogFileOf } from '../server/view-log.mts';
import { buildsOnSdk, hasSdkComponents, lookupOutputOf, lookupPart } from './part-lookup.mjs';
import {
  dropRestyles,
  editPart,
  overrideCommand,
  rebuildPart,
  sdkChange,
  shareStyle,
  startRound1,
  useElement,
} from './commands/change.mjs';
import { createProduct, createSketch, printUnusedFonts } from './commands/create.mjs';
import { SAMPLE_FIELD_RULE, sampleCommand } from './commands/sample.mjs';
import { copyDirection, describeDirection, markSketchReady } from './commands/ready.mjs';
import { markAddressed, requestRound, requireSketch, sortDrawingCommand } from './commands/round.mjs';
import {
  COST_MAX,
  DESCRIPTION_MAX,
  OWN_WORK_COMMANDS,
  UsageError,
  agentCommand,
  layers,
  onlyProductOf,
  productsOf,
  projectRootAbove,
  reportedWorkOf,
  isHeadlessRun,
  requireName,
} from './commands/shared.mjs';
import { foundationChangeEditsOf } from './commands/foundation-changes.mjs';
import {
  openWork,
  placeholderEditsOf,
  printWork,
  recordToldWork,
  stillOpenWorkOf,
  unreportedMergesOf,
  waitForWork,
} from './commands/work.mjs';

/** @import { AddressedOptions, CopyOptions, CreateOptions, DescribeOptions, EditOptions, ReadyOptions, SdkChangeOptions, SortOptions } from './commands/shared.mjs' */
/** @import { OverrideOptions } from './commands/change.mjs' */

const HEADLESS_WAIT_NOTE = 'Headless run (claude -p): checking once, not blocking. Use wait --once here.';

/** @param {boolean} headless */
const waitStepsOf = (headless) =>
  headless
    ? `2. Run wait --once in the foreground: it checks once without blocking (0 with open notes or round requests,
   2 without). This is a run without a person watching (claude -p): a background wait never wakes you, and a wait
   without --once or --timeout checks once and returns instead of blocking.
     ${agentCommand} wait --once --product <p>
3. Run wait --once again after it returns, when you finish a step: it reports everything not told yet,`
    : `2. Run wait in the background with completion notifications. wait blocks until new work
   arrives (or --timeout runs out): in the foreground it stops you. It exits 0 for new work,
   or 2 on timeout. In Claude Code, run it as its own Bash call with run_in_background: true,
   with nothing chained before it:
     ${agentCommand} wait --product <p>
   In a plain shell, put the whole line in the background (a bare & covers only the last command):
     (${agentCommand} wait --product <p>; echo "exit $?") > wait.log 2>&1 &
   wait --once checks once without blocking (0 with open notes or round requests, 2 without). Use it in a run
   without a person watching (claude -p): there a background wait never wakes you, and a wait without --once
   or --timeout checks once and returns instead of blocking.
3. Re-arm wait in the background after it returns: it reports everything not told yet,`;

/** @param {boolean} [headless] */
export const helpOf = (headless = isHeadlessRun()) => `Usage: ${agentCommand} <command> [--project <dir>]
Example: ${agentCommand} create --product <p> --layer ${layers[0]} --name logo
Layers: ${layers.join(', ')}.
The project defaults to the current directory. A product is a folder under
<project>/.ethlete/design; a wrong --product lists the existing ones.

  create --product <p> --layer <layer> --name <name> [--directions a,b,c] [--brief "<what it is for>"]
         (for a page, pass --brief: what the user wants the page for, in their words; a page whose layout is
         given, such as legal text, an imprint or a list, needs one direction: --directions a)
  create --product <p> --layer <layer> --name <name> --parent <sketch>   (a sub-sketch for a missing part)
  create --new-product --product <p> ...   (starts product <p> in a project that has other products)
  lookup --product <p> [--catalog] [--instead-of <discarded part>] <name>...   (merged part, @ethlete/components or missing: run before a sub-sketch; --catalog lists every SDK component; --instead-of: the names take over the job of a part the user discarded)
  open [--product <p>] [--verbose]
  wait [--product <p>] [--timeout <seconds>] [--once] [--verbose]
  round --product <p> --sketch <id> [--from a,b] [--note "<text>"] [--directions]
        (--note: the round note when none is open; --directions: a worked-out sketch gets three directions to pick)
  addressed --product <p> --sketch <id> (--note <id> | --round <r>)
  copy --product <p> --sketch <id> --from a --to b,c   (draw a fully, copy it into the empty directions, then change only what differs)
  describe --product <p> --sketch <id> --direction <key> --description <text> --cost <text>   (--description: at most ${DESCRIPTION_MAX} characters; --cost: at most ${COST_MAX} characters)
  ready --product <p> --sketch <id> [--blocks <layer>/<name>,... | none] [--verbose]   (a pages sketch: the blocks of the page, see create)
  font --product <p> --family "<Family>" [--weights 400,700] [--styles normal,italic]   (fetches an open-licence Fontsource font)
  asset-remove --product <p> <assets file>...   (deletes files in assets/ that no part or sketch uses, e.g. fonts/<file>.woff2;
         never rm them yourself)
  task --product <p> <layer>/<name>   (what implementing a merged part in the app takes: its data inputs by shape, never sample values)
  edit --product <p> --part <layer>/<name> [--way fix|directions]   (fix: a clear note, applied to a; directions: draw a, b, c)
  sort --product <p> --sketch <id> --drawing <id> --to <destination>   (an old drawing of a page change; --to ${DESTINATION_USAGE})
  sdk-change --product <p> --part <layer>/<name> --component <name>   (only when a note asks for it; needs an SDK checkout picked in Studio)
  override --product <p> --component <name> --reason "<note text>"   (only from the user's open note on components/<name>)
  use-element --product <p> --element elements/<name>   (one change of every merged part that copies the element)
  drop-restyles --product <p>   (one change that removes every unused control restyle)
  share-style --product <p> [--selector '[et-button].x']   (one change that moves a control restyle of several parts into one element)
  rebuild --product <p> --part <layer>/<name> --note <id> [--publish <map.json>]   (a note on one case of a matrix part)
  rebuild-round --product <p> --part <layer>/<name> --note <id>   (round 1 on the published rebuild)
  sample --product <p> --records <file> --shape <Type> --name <record> [--field key=value]... [--media key=<assets file>]...
         [--part <layer>/<name> --input <name> [--as-list]] (a sample record in sample-data/: values that come from an
         API or CMS in the real product. ${SAMPLE_FIELD_RULE} A --field value found in none, nor named with its field
         in a designer comment, gets a hint; --media moves the image out of assets/, --part wires the records to the part's
         input: one case per record, with --as-list one case whose input is the array of all records, e.g. a start page
         that shows the whole item list, declared as input.required<Item[]>())
  sample --product <p> --part <layer>/<name> --input <name> --remove | --rename <new input>   (drop the sample wiring
         of an input, or move it to the input's new name; the records stay)
  sample --product <p> --list   (the images in assets/ that --media can move)
  log [--minutes <n>]   (what Studio showed in the last n minutes, default 5: views, cells, design stylesheets, HMR, errors)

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
Write files only in the direction folders this tool prints and the product's assets folder (sample-data/ only
through sample)
(and the wait log of step 2):
no helper scripts or scratch files anywhere else, not in /tmp either; edit the direction
files directly. Read files with the Read tool; search them with grep (shell).
Read a file, also a task's output file, with the Read tool, never cat, head, tail or sed in Bash.

1. Run create, then fill only template and styles in each direction.component.ts.
   Style with Tailwind utility classes in the template first: the create output lists the utility names
   per role (bg-surface-background, p-4, rounded-md, font-heading, hover:bg-surface-tint). Write own styles
   only where no utility reaches (the host, pseudo-elements, keyframes), with the product's theme tokens.
   To style an SDK component, take the first step of this ladder that fits: 1. an input (variant, color, pressed, ...);
   2. a public --et-* variable, set product-wide in the foundations (e.g. --et-badge-font-size for et-badge); 3. one
   property is missing: one product-wide rule on the SDK's public class (.et-button) in the product's own
   @layer components, kept in the foundations, which Studio lists as a deviation from the SDK; 4. headless, only when
   the anatomy is different. Never use a !-utility, a --_et-* private variable or a per-instance tweak where an input fits.
   An error, warning or success colour comes from the product's colour theme of that type: put the class
   et-color--<theme name> (e.g. et-color--error) on the element, and the tone utilities in it (text-tone-text,
   border-tone-fill, bg-tone-fill with text-tone-on-fill) draw in that theme. An SDK part such as et-hint or
   et-form-error takes it by itself.
   For a raised card, panel, dialog or summary box, put etAutoSurface on the element that paints the background.
   Import AutoSurfaceDirective from @ethlete/core and add it to imports for a template element or to
   hostDirectives if :host paints the surface. Keep the background placeholder on that element until colours merge.
   Each direction has its own style scope: style the host with :host and use any class name.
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
${waitStepsOf(headless)}
   also work that arrived between waits, and nothing your own commands printed. Leave notes open until a round starts or a note is addressed.
   A note on one direction starts no round: the user collects notes and starts the round with "Neue Runde"
   in Studio, and wait reports the round request; until then start no round and change no direction.
   A whole-sketch note (on the round) is a round request itself: wait prints the round command with it, run it.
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
   theme does not define, a switch combination that fails, low contrast, text faded by opacity or a clipped element: fix
   it and run ready again. Every other finding, such as a fixed width or a copy of a merged part's markup, is a hint:
   ready marks the sketch and prints it.
   A sketch that imports a part with an open change checks against that change: finish it and run
   ready without waiting for the merge, and never push the user to merge; Studio merges the change first.
   For a scoped rebuild, work out one render with its real inputs and switches. The user's merge replaces
   the old case matrix and the rebuild, and updates the placements that import the board in Studio.

Next: run create with --layer and --name for the part the user requested.`;

/** @type {Record<string, string[]>} */
const commandOptions = {
  create: ['product', 'layer', 'name', 'directions', 'parent', 'brief', 'new-product'],
  lookup: ['product', 'catalog', 'instead-of'],
  task: ['product'],
  open: ['product', 'verbose'],
  wait: ['product', 'timeout', 'once', 'verbose'],
  log: ['minutes'],
  round: ['product', 'sketch', 'from', 'note', 'directions'],
  addressed: ['product', 'sketch', 'note', 'round'],
  describe: ['product', 'sketch', 'direction', 'description', 'cost'],
  copy: ['product', 'sketch', 'from', 'to'],
  ready: ['product', 'sketch', 'blocks', 'verbose'],
  edit: ['product', 'part', 'way'],
  sort: ['product', 'sketch', 'drawing', 'to'],
  font: ['product', 'family', 'weights', 'styles'],
  'asset-remove': ['product'],
  'sdk-change': ['product', 'part', 'component'],
  override: ['product', 'component', 'reason'],
  'use-element': ['product', 'element'],
  'drop-restyles': ['product'],
  'share-style': ['product', 'selector'],
  rebuild: ['product', 'part', 'note', 'publish'],
  'rebuild-round': ['product', 'part', 'note'],
  sample: [
    'product',
    'records',
    'shape',
    'name',
    'field',
    'media',
    'part',
    'input',
    'list',
    'as-list',
    'remove',
    'rename',
  ],
};

/** @type {string | null} */
let stepTimesFile = null;

/** @param {string[]} argv */
async function main(argv) {
  const [command, ...args] = argv;
  if (!command || command === '--help' || args.includes('--help')) {
    console.log(helpOf());
    return;
  }
  if (!Object.hasOwn(commandOptions, command)) throw new UsageError(`Unknown command ${command}.`);

  if (command === 'create' && args.some((arg) => /^--(sketch|target)(=|$)/u.test(arg))) {
    throw new UsageError(
      'create builds the sketch id itself: pass --layer <layer> and --name <name> instead of --sketch or --target.',
    );
  }

  const { values, positionals } = parseArgs({
    allowPositionals: command === 'lookup' || command === 'task' || command === 'asset-remove',
    args,
    options: Object.fromEntries(
      ['project', ...(commandOptions[command] ?? [])].map((name) => [
        name,
        {
          ...(command === 'sample' && (name === 'field' || name === 'media') ? { multiple: true } : {}),
          type:
            name === 'once' ||
            name === 'verbose' ||
            name === 'new-product' ||
            (command === 'lookup' && name === 'catalog') ||
            (command === 'sample' && (name === 'list' || name === 'as-list' || name === 'remove')) ||
            (command === 'round' && name === 'directions')
              ? 'boolean'
              : 'string',
        },
      ]),
    ),
  });
  const flags =
    /** @type {{ project?: string; product?: string; sketch?: string; parent?: string; once?: boolean; timeout?: string; verbose?: boolean; "new-product"?: boolean; catalog?: boolean; "instead-of"?: string }} */ (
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
    command === 'asset-remove' ||
    command === 'sdk-change' ||
    command === 'override' ||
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
    command === 'sample' ||
    flags.product !== undefined
  ) {
    requireName('product', flags.product);
  }
  if (command !== 'wait' || flags.once) stepTimesFile = stepTimesFileOf(options.designRoot);
  recordAgentSession(options.designRoot);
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

  const before = OWN_WORK_COMMANDS.has(command)
    ? new Set((await timeStep('open work before', () => openWork(options))).keys())
    : null;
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
      const insteadOf = options['instead-of'];
      const discarded = discardedPartsOf(designRoot, product).map(({ name }) => name);
      if (insteadOf !== undefined && !discarded.includes(insteadOf))
        throw new UsageError(
          `--instead-of ${insteadOf}: ${product} has no such discarded part` +
            `${discarded.length ? `; discarded: ${discarded.join(', ')}` : ''}.`,
        );
      for (const line of lookupOutputOf(looked, usersByPart, { fullCatalog: Boolean(options.catalog), insteadOf }))
        console.log(line);
      break;
    }
    case 'task': {
      const [part, ...extra] = positionals;
      if (!part || extra.length)
        throw new UsageError('task needs exactly one part: task --product <p> <layer>/<name>.');
      const { designRoot } = options;
      const result = productTaskOf({ designRoot, product: options.product || onlyProductOf(designRoot), part });
      if (!result.ok) throw new Error(result.error);
      console.log(result.text);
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
      const placeholders = [...(await placeholderEditsOf(options)), ...(await foundationChangeEditsOf(options))];
      const headlessBlocking = !flags.once && flags.timeout === undefined && isHeadlessRun();
      if (headlessBlocking) console.error(HEADLESS_WAIT_NOTE);
      if (flags.once || headlessBlocking) {
        const told = toldWorkOf(options.designRoot);
        const open = await openWork(options);
        await recordToldWork(options, open.keys());
        const untold = new Map([...open].filter(([key, { once }]) => !once || !told.has(key)));
        const fresh = [...reportedWorkOf(untold), ...unreportedMergesOf(options).map(([, entry]) => entry)];
        const work = [...fresh, ...placeholders];
        const stillOpen = stillOpenWorkOf(open).filter((entry) => !work.includes(entry));
        await printWork({ options, work, stillOpen, waiting: true });
        if (!work.length) process.exitCode = 2;
        break;
      }
      if (placeholders.length) {
        const fresh = unreportedMergesOf(options).map(([, entry]) => entry);
        await printWork({
          options,
          work: [...fresh, ...placeholders],
          stillOpen: stillOpenWorkOf(await openWork(options)),
          waiting: true,
        });
        break;
      }
      const work = await waitForWork(options);
      const newPlaceholders = work.size
        ? [...(await placeholderEditsOf(options)), ...(await foundationChangeEditsOf(options))]
        : [];
      await printWork({
        options,
        work: [...work.values(), ...newPlaceholders],
        stillOpen: stillOpenWorkOf(await openWork(options), work),
        timedOut: !work.size,
        waiting: true,
      });
      if (!work.size) process.exitCode = 2;
      break;
    }
    case 'round':
      requestRound(/** @type {Parameters<typeof requestRound>[0]} */ (options));
      break;
    case 'addressed':
      markAddressed(/** @type {AddressedOptions} */ (options));
      break;
    case 'sdk-change':
      await sdkChange(/** @type {SdkChangeOptions} */ (options));
      break;
    case 'override':
      overrideCommand(/** @type {OverrideOptions} */ (options));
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
    case 'asset-remove': {
      if (!positionals.length) throw new UsageError('asset-remove needs at least one file in assets/.');
      const { removed, refused } = removeProductAssets(options.designRoot, flags.product ?? '', positionals);
      for (const path of removed) console.log(`Removed ${path}`);
      for (const { reason } of refused) console.error(`Kept: ${reason}.`);
      if (refused.length) process.exitCode = 1;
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
    case 'log': {
      const minutes = Number(/** @type {{ minutes?: string }} */ (values).minutes ?? 5);
      if (!(minutes > 0)) throw new UsageError('log needs --minutes <n> with n > 0.');
      const file = viewLogFileOf(options.designRoot);
      const lines = formatViewLog(readViewLog(file, minutes));
      console.log(lines.length ? lines.join('\n') : `No Studio view events in the last ${minutes} min (${file}).`);
      break;
    }
    case 'sample':
      await sampleCommand(/** @type {import('./commands/sample.mjs').SampleOptions} */ (options));
      break;
  }
  if (before) {
    const after = await timeStep('open work after', () => openWork(options));
    await recordToldWork(
      options,
      [...after.keys()].filter((key) => !before.has(key) && !key.startsWith('note ')),
    );
  }
}

const argv = process.argv.slice(2);
startStepTimes(argv[0] ?? '', argv.slice(1));
try {
  await main(argv);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  const parseError = error instanceof TypeError && String(Reflect.get(error, 'code')).startsWith('ERR_PARSE_ARGS');
  if (error instanceof UsageError || parseError) console.error('Next: run with --help to check the command.');
  process.exitCode = 1;
} finally {
  finishStepTimes({ file: stepTimesFile, exitCode: Number(process.exitCode ?? 0) });
}
