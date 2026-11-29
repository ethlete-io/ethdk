import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const APPROVED_WRITES_FILE = 'et-design-approved.log';

const PART_FILE = /^(\.ethlete\/design\/[^/]+\/(?:foundations|components|elements|pages)\/[^/]+)\/.+$/u;
const ROOT_FILE = /^\.ethlete\/design\/[^/]+\/(?:fixtures\.ts|capabilities\.json)$/u;

/** The entries of `git diff --cached --raw -z --no-renames --no-abbrev`. */
export const stagedEntriesOf = (raw) => {
  const fields = raw.split('\0');
  const entries = [];

  for (let index = 0; index + 1 < fields.length; index += 2) {
    const [, , src, dst, status] = fields[index].split(' ');

    if (status) entries.push({ status: status[0], src, dst, path: fields[index + 1] });
  }

  return entries;
};

/**
 * The staged entries that change a merged design part, its product's `fixtures.ts` or `capabilities.json` with
 * content no design command approved. `inHead(dir)` answers whether a part folder exists in HEAD.
 */
export const refusedEntriesOf = ({ entries, approved, inHead }) => {
  const allowed = new Set(approved.split('\n').filter(Boolean));

  return entries.filter(({ status, src, dst, path }) => {
    const part = PART_FILE.exec(path)?.[1];

    if (!part && !ROOT_FILE.test(path)) return false;
    if (status === 'A' && (!part || !inHead(part))) return false;

    return status === 'D' ? !allowed.has(`D ${src} ${path}`) : !allowed.has(`M ${dst} ${path}`);
  });
};

export const refusalOf = (refused) =>
  [
    'design-part-guard: these files of merged design parts changed without `sketch merge` or `part remove`:',
    ...refused.map(({ status, path }) => `  ${status} ${path}`),
    'Change a part through a sketch: `yarn et:design sketch new <layer>/<name> --variants a --by <model id>`,',
    'then `yarn et:design sketch merge <layer>/<name> --by <model id>`; a sketch carries fixtures.ts too.',
    'Remove a part with `yarn et:design part remove <layer>/<name> --by <model id>`.',
    'Commit capabilities.json entries with `yarn et:design commit-hunks <file> --id <capability>`.',
    'Unstage and restore these paths; never hand-edit a merged part.',
  ].join('\n');

const git = (args) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const main = () => {
  const staged = git(['diff', '--cached', '--raw', '-z', '--no-renames', '--no-abbrev', '--', '.ethlete/design']);

  if (staged.status !== 0) {
    process.stderr.write(staged.stderr);

    return 1;
  }

  const log = git(['rev-parse', '--path-format=absolute', '--git-path', APPROVED_WRITES_FILE]).stdout.trim();
  const refused = refusedEntriesOf({
    entries: stagedEntriesOf(staged.stdout),
    approved: log && existsSync(log) ? readFileSync(log, 'utf8') : '',
    inHead: (dir) => git(['ls-tree', '--name-only', 'HEAD', '--', `${dir}/`]).stdout.trim() !== '',
  });

  if (refused.length === 0) return 0;

  console.error(refusalOf(refused));

  return 1;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exit(main());
