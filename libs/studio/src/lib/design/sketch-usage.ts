import { argsOf, authorOf, NEEDS_AUTHOR } from './system/sketch/cli-args';
import { SKETCH_USAGE } from './usage-lines';

export const SKETCH_COMMAND_NAMES = [
  'new',
  'cases',
  'reference',
  'variant',
  'round',
  'note',
  'covers',
  'list',
  'report',
  'ready',
  'hold',
  'release',
  'check',
  'preview',
  'rebase',
  'rebase-open',
  'pick',
  'merge',
  'discard',
  'target',
  'reject',
  'reopen',
  'recommend',
  'sub-part',
  'migrate',
] as const;

export type SketchCommandName = (typeof SKETCH_COMMAND_NAMES)[number];

const FLAG_HELP: Record<string, string> = {
  '--variants': 'the variant folders to open, a comma list: a,b,c',
  '--variant-note':
    "the note of one variant, kept in sketch.json apart from the part's merged note; repeat it per variant: a=<text>",
  '--by': 'the exact model id the coordinator gave you, e.g. claude-opus-5-5',
  '--name':
    'a second sketch on a part that has one: it lives in its own folder and is addressed as <layer>/<name>@<sketch name>',
  '--like': 'start each variant from another part, or from a variant of the open sketch on it',
  '--override':
    'on a base part: merge into a product copy that overrides the base, not into the base; on a product override: sketch that copy; needs --reason',
  '--into-base':
    'on a part the product overrides: start from the product copy, merge into the base and remove the copy',
  '--product-only':
    'on a new component or element of a product with a base: the part is for this product alone; without it sketch new refuses and names the base part to change or the command that opens the new part in the base; needs --reason',
  '--until-sketch':
    'on hold: the open sketch the change waits on; <base>:<layer>/<name> names a sketch on the base, so a product change waits for the base change it needs',
  '--for':
    'on new: the open sketch this one is a sub-sketch of, after the user chose its direction; that sketch is not ready and does not merge until this one merged (the reason of a discarded one becomes a comment on this sketch, shown by inbox and status, and this sketch goes back in progress; the comment ends in a next step from the SDK or "Ohne <part> weiter": you propose it to the user and draw nothing before the answer); <product>: names a sketch of the product whose base this one opens in; it opens as a seed with one variant a, the part as the chosen direction draws it, and waits for the user\'s "So ausarbeiten" or "Erst 3 Richtungen"',
  '--ready':
    'on new: run sketch ready (its gates are the check) right after opening the sketch; it fails when either refuses and the sketch stays in progress',
  '--ported':
    'on rebase, repeatable: the conflicting files of this variant hold the product change already, ported by hand - keep them and rebase',
  '--round': 'the title of a new round; on note: the key of the round whose note to rewrite',
  '--round-note': 'what the new round shows',
  '--from': 'the variant to copy',
  '--title': 'the new title of the round',
  '--drops': 'the states the round drops on purpose, a comma list',
  '--asks':
    "the states the round asks its question in, a comma list; ready refuses two variants that differ in one by under 2 % of the frame (default: the states the round's variants add, else the states they change); redraw one variant if the check reports a look-alike",
  '--cases':
    'every case the source design (old design or brief) shows of this part, as the state names that draw it (mobile, hover, focus, long-title, new-episode); ready refuses a variant without a state per case, and no command removes one',
  '--not':
    'on cases: a label of the source design the product does not show (a badge, a status word); ready stops asking a state for it, --reason says why',
  '--keeps':
    'on reference: the variant that keeps the reference look as it is (its picture, shape and text); ready refuses a sketch with a reference that no live variant of the running round keeps, or whose keeping variant drops an element the reference shows',
  '--departs':
    "on reference: the user's words that ask the running round to leave the reference look; that round then needs no variant that keeps it",
  '--variant':
    'the variant the command is about; on merge, the only live variant of a sketch with no pick; on recommend, the variant other sketches draw a new part of this one in; on sub-part, the variant that builds the parts',
  '--allowed-by':
    'the plan entry that lets the merge go without a pick in Studio; noted in merged.json, needs --variant',
  '--mandate':
    "on pick: the quoted chat text that tells the agent to pick; recorded as the agent's own (--by), never as a person's",
  '--preset':
    'on pick: the product width (a presets key) the pick is for; it merges once every width has a pick of one variant, and refuses picks that differ per width',
  '--replace-note': "on merge: also write --note over each target part's note",
  '--reason':
    'why; required on discard; on reject of a variant that is rejected already it sets the reason of that rejection; stored with who wrote it; with --override or --product-only: why the part stays in the product, kept in sketch.json ownership',
  '--until': 'what the pending change waits on: an open decision, a helper still to land',
  '--done': 'end the live report of the variant',
  '--reopen': 'on report or ready: move a ready sketch back to in progress; a picked one keeps its pick',
  '--product': 'the product; needed only when config.json declares more than one and no other product has the sketch',
  '--json': 'print JSON',
  '--remove': 'on sub-part: drop the mark of each named part',
  '--not-rebuild-of':
    'on sub-part: the existing part (<holder>:<name>, e.g. sdk:slider) the one named sub-part, or the target for markup it draws inline, is not a rebuild of; <difference> states what it is that the existing part is not',
  '--fix': "write the variants in the checkout's Prettier format first",
  '--no-visible-change':
    'allow variants that all draw the same pixels as the product. After ready, the sketch waits for review in Studio',
};

const VERDICT_BY_HELP =
  "a model id records the verdict as the agent's; --by designer records it as the designer's - only when the designer said it at this terminal";

const NOTE_HELP: Record<string, string> = {
  new: 'what the first round shows',
  variant: 'why the running round lost; needed with --round',
  round: 'what the round shows',
  merge: "why this variant; noted in merged.json, the part's note stays",
};

export const COMMAND_HELP: Record<string, string> = {
  pick: 'picks the variant and merges it at once, as one step; it takes no --note',
  merge: 'merges the variant the user picked in Studio; to pick one yourself, run sketch pick',
  migrate:
    'sorts one drawing of a merged page the sketch migrates (sketch new lists them): to the sub-part it changes, to a switch value of the page, or to the checker only; ready refuses while one is unsorted or its sub-part has not merged',
};

/** The command's summary and one line per flag the usage line names, for `sketch <command> --help`. */
export const sketchFlagHelpOf = (usage: string) => {
  const command = usage.split(' ')[1] ?? '';
  const help: Record<string, string | undefined> = {
    ...FLAG_HELP,
    '--note': NOTE_HELP[command],
    ...(command === 'note' ? { '--preset': 'the product width (a presets key) the variant note applies to' } : {}),
    ...(command === 'reject' ? { '--by': 'designer only' } : {}),
    ...(command === 'reopen' ? { '--by': VERDICT_BY_HELP } : {}),
  };
  const summary = COMMAND_HELP[command];

  return [
    ...(summary ? [`  ${summary}`] : []),
    ...[...new Set(usage.match(/--[a-z-]+/gu) ?? [])].flatMap((flag) =>
      help[flag] === undefined ? [] : [`  ${flag.padEnd(16)}${help[flag]}`],
    ),
  ];
};

export const WRITES = new Set([
  'new',
  'cases',
  'reference',
  'target',
  'variant',
  'round',
  'note',
  'covers',
  'report',
  'ready',
  'hold',
  'release',
  'rebase',
  'pick',
  'merge',
  'discard',
  'recommend',
  'sub-part',
  'migrate',
  'reject',
  'reopen',
]);

/** The value flags and switches the usage line of a sketch command names. */
export const flagsOf = (command: string) => {
  const line = SKETCH_USAGE.find((usage) => usage.startsWith(`sketch ${command} `)) ?? '';
  const named = [...line.matchAll(/(--[a-z-]+)( (?=[<a-z0-9]))?/gu)];
  const unique = (flags: string[]) => [...new Set(flags)];

  return {
    values: unique(named.filter(([, , value]) => value).map(([, flag]) => flag ?? '')),
    switches: unique(named.filter(([, , value]) => !value).map(([, flag]) => flag ?? '')),
  };
};

/** The usage-error lines `sketch <argv>` would print and exit 2 with, or null when its arguments parse. */
export const sketchUsageErrorOf = (argv: string[], invocation: string): string[] | null => {
  const [command = '', ...rest] = argv;
  const args = argsOf(rest, flagsOf(command));
  const unauthored = typeof args !== 'string' && WRITES.has(command) && authorOf(args) === null;

  if ((SKETCH_COMMAND_NAMES as readonly string[]).includes(command) && typeof args !== 'string' && !unauthored)
    return null;

  return [
    ...(typeof args === 'string' ? [args] : []),
    ...((SKETCH_COMMAND_NAMES as readonly string[]).includes(command) ? [] : [`unknown sketch command "${command}"`]),
    ...(unauthored ? [`sketch ${command} ${NEEDS_AUTHOR}`] : []),
    SKETCH_USAGE.map((line) => `usage: ${invocation} ${line}`).join('\n'),
  ];
};
