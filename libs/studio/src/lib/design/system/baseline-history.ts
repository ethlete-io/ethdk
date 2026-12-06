import { catFilesOf, git as gitText } from '../git-reader';
import { AsyncLocalStorage } from 'async_hooks';
import { existsSync, readFileSync } from 'fs';
import { basename, dirname } from 'path';

type BaselineHistory = { head: string; texts: string[] };

const histories = new AsyncLocalStorage<Map<string, BaselineHistory>>();

export const withBaselineHistory = <T>(run: () => T): T => histories.run(new Map(), run);

const committedTextsOf = (file: string): string[] | null => {
  const cwd = dirname(file);
  const path = `./${basename(file)}`;
  const git = (args: string[]) => gitText(args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  const history = histories.getStore();
  let head: string | undefined;
  let versions: string[];

  try {
    head = history && git(['rev-parse', '--verify', 'HEAD']).trim();
    const cached = history?.get(file);

    if (cached && cached.head === head) return cached.texts;

    versions = git(['log', '--format=%H', ...(head ? [head] : []), '--', path])
      .split('\n')
      .filter(Boolean);
  } catch {
    return null;
  }

  try {
    const texts = catFilesOf(
      versions.map((sha) => `${sha}:${path}`),
      { cwd },
    ).map((blob) => blob?.toString('utf8') ?? '');

    if (head) history?.set(file, { head, texts });

    return texts;
  } catch {
    return versions.map(() => '');
  }
};

/** The entries of a baseline file's text, each as its name and the identity a committed version must hold. */
export type BaselineIdentitiesOf = (text: string) => [name: string, identity: string][];

/**
 * The names of the entries of the baseline `file` whose identity is not in every committed version of it, so the list
 * may only shrink: an entry added, added back or changed after the file was first committed counts. An uncommitted
 * file adds none. With `groupOf`, only a version that holds an identity of the same group counts, so a new group may
 * start with entries.
 */
export const addedBaselineNamesOf = (options: {
  file: string;
  identitiesOf: BaselineIdentitiesOf;
  groupOf?: (identity: string) => string;
}) => {
  const { file, identitiesOf, groupOf } = options;

  if (!existsSync(file)) return [];

  const texts = committedTextsOf(file);

  if (texts === null) return [];

  const committed = texts.map((text) => new Set(identitiesOf(text).map(([, identity]) => identity)));

  return identitiesOf(readFileSync(file, 'utf8'))
    .filter(([, identity]) =>
      committed.some(
        (set) => !set.has(identity) && (!groupOf || [...set].some((other) => groupOf(other) === groupOf(identity))),
      ),
    )
    .map(([name]) => name)
    .sort((a, b) => a.localeCompare(b));
};
