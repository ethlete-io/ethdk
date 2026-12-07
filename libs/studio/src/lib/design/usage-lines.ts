export const CALL_STATES = ['scaffolded', 'drawing', 'checking', 'ready', 'failed'] as const;

export const INTERACTION_NAMES = ['hover', 'focus-visible', 'active', 'disabled'] as const;

export const MOTION_MODE_NAMES = ['full', 'reduced'] as const;

export const ASSET_SHOT_USAGE = 'shot --asset <file> [--product <name>] [--width <px>] [--out <file>]';

export const TOKEN_USAGE = 'token <name> [--product <name>] [--hex]';

export const MOTION_USAGE = `motion shots <layer>/<name> <motion> [--variant <key>] [--mode <${MOTION_MODE_NAMES.join('|')}>] [--preset <preset> | --width <px>] [--scale <1-4>] [--product <name>] [--surface <name>] [--color <name>] [--scheme <light|dark>] [--out <file>]
  motion flow <flow> <line id | part#state→part#state> [--mode <${MOTION_MODE_NAMES.join('|')}>] [--preset <preset>] [--scale <1-4>] [--product <name>] [--surface <name>] [--color <name>] [--scheme <light|dark>] [--out <file>]`;

export const TIMINGS_USAGE = 'timings [--since <n>m|h|d] [--command <command>]';

export const SHOT_USAGE = `shot <layer>/<name>[@<sketch>] --states [--variants [--all-states] [--round <key>[,<key>...]] [--variant <name>[,<name>...]] [--all] [--at <commit>] [--diff-props] [--in <layer>/<name>]] [--state <name>[,<name>...]] [--interaction <${INTERACTION_NAMES.join('|')}>] [--preset <preset> | --width <px>] [--scale <1-4>] [--crop <x,y,width,height> | --crop changed] [--product <name>] [--surface <name>] [--color <name>] [--scheme <light|dark>] [--out <file>]`;

export const COMMIT_HUNKS_USAGE =
  'commit-hunks <file> --part <layer>/<name> [--part <layer>/<name>]… [--id <capability>]… [--message <text>]';

export const MCP_USAGE = 'mcp';

export const COMPLETE_USAGE =
  'complete <layer>/<name> [--variant <key> | --handoff] [--product <name>] | complete --handoff [--product <name>] | complete --request <layer>/<name>.<control>.<requirement> --reason <text> [--product <name>]';

export const SKETCH_USAGE = [
  'sketch new <layer>/<name> [<layer>/<name>…] --variants a,b,c --by <model id> [--like <layer>/<name>[:<variant>]] [--name <sketch name>] [--round <title>] [--note <what the user reads as the column head>] [--asks <state,state>] [--cases <state,state>] [--variant-note <variant>=<text>]… [--override --reason <why> | --into-base | --product-only --reason <why>] [--for <sketch, as [<product>:]<layer>/<name>>] [--ready] [--product <name>]',
  'sketch cases <layer>/<name> [<state,state>] [--not <label> --reason <text>] --by <model id> [--product <name>]',
  'sketch reference <layer>/<name> [<state>=<image>] [--keeps <variant>] [--departs <what the user asked>] --by <model id> [--product <name>]',
  'sketch variant <layer>/<name> <variant>[,<variant>…] --from <variant> --by <model id> [--round <title> --note <why the running round lost> [--round-note <what the new round shows: the user reads it as the column head>] [--asks <state,state>]] [--product <name>]',
  'sketch round <layer>/<name> <round> [--title <text>] [--note <what the user reads as the column head>] [--drops <state,state>] [--asks <state,state>] --by <model id> [--product <name>]',
  'sketch covers <layer>/<name> [[<layer>/<name>:]<state>[@<x>,<y>,<w>,<h>]…] --by <model id> [--product <name>]',
  'sketch note <layer>/<name> [<variant>] <text> [--round <round> | --preset <preset>] --by <model id> [--product <name>]',
  'sketch target add <layer>/<name> <layer>/<name> [--override --reason <why> | --into-base | --product-only --reason <why>] --by <model id> [--product <name>]',
  'sketch target remove <layer>/<name> <layer>/<name> --by <model id> [--product <name>]',
  'sketch list [--product <name>] [--json]',
  'sketch report <layer>/<name> --variant <key> --by <model id> (<text> | --done) [--reopen] [--product <name>]',
  'sketch ready <layer>/<name> [--no-visible-change] [--reopen] --by <model id> [--product <name>]',
  'sketch hold <layer>/<name> (--until <what the change waits on> | --until-sketch <sketch, as [<base>:]<layer>/<name>[@<sketch>]>) --by <model id> [--product <name>]',
  'sketch release <layer>/<name> --by <model id> [--product <name>]',
  'sketch check [<layer>/<name>] [--fix] [--no-visible-change] [--product <name>]',
  'sketch preview <layer>/<name> <variant> [--product <name>] [--json]',
  'sketch rebase <layer>/<name> [--ported <variant>] --by <model id> [--product <name>]',
  'sketch rebase-open --commit <rev> [--product <name>] [--json]',
  'sketch pick <layer>/<name> --variant <key> [--preset <name>] [--mandate <quoted chat text>] --by <model id> [--product <name>]',
  'sketch merge <layer>/<name> [--note <reason> [--replace-note]] [--variant <key> --allowed-by <plan ref>] --by <model id> [--product <name>]',
  'sketch discard <layer>/<name> --reason <why> --by <model id> [--product <name>]',
  'sketch reject <layer>/<name> --variant <key> [--reason <text>] --by designer [--product <name>]',
  'sketch reopen <layer>/<name> --variant <key> [--reason <text>] --by <model id | designer> [--product <name>]',
  'sketch recommend <layer>/<name> --variant <key> --by <model id> [--product <name>]',
  'sketch migrate <layer>/<name> <drawing> sub-part <layer>/<name> | switch <name>=<value> | checker --by <model id> [--product <name>]',
  'sketch sub-part <layer>/<name> <layer>/<name>[,<layer>/<name>…] [<difference>] --variant <key> [--not-rebuild-of <holder>:<name>] [--remove] [--override --reason <why> | --into-base | --product-only --reason <why>] --by <model id> [--product <name>]',
];

export const HARNESS_USAGE = 'harness --product <name> [--check]';

export const LINT_USAGE = 'lint <file>…';

export const COMPARE_USAGE =
  'compare <layer>/<name> | --all --product <name> | --affected --product <name> [--url <app dev server url>] [--state <name>[,<name>...]] [--preset <name>] [--live [--sketch <variant>]] [--base <rev>]';

export const READY_USAGE =
  'ready <layer>/<name> --product <name> [--url <app dev server url>] --by <model id | designer>';

export const ACTIONS_USAGE =
  'actions <layer>/<name> --product <name> [--url <app dev server url>] [--state <name>] | actions [<layer>/<name>] --product <name> --live [--url <app build url>]';

export const PART_USAGE =
  'part remove <layer>/<name> --by <model id> [--product <name>] [--repoint <capability-id>=<layer>/<name>:<action>]...';

export const TASK_USAGE =
  'task <layer>/<name> --product <name> [--verify [<rev>] [--url <app dev server url>]] | task <layer>/<name> <layer>/<name>... --product <name> --verify <rev> [--url <app dev server url>]';

export const DOM_USAGE = 'dom <layer>/<name> --product <name> [--state <name>] [--app] [--url <app dev server url>]';
