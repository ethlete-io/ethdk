import { existsSync, readFileSync, realpathSync } from 'fs';
import { dirname, relative, resolve, sep } from 'path';
import { approveWritesFlow } from '../approved-writes';
import { withProductLock, writeDecisionFile } from '../product-lock';
import { openJournalOf } from '../write-journal';
import { ResolvedProduct } from '../resolve-product';
import { writeMergeChangeset } from './merge-changeset';
import { filesBelow } from '../assets';
import { partFilesOf } from '../product';
import { Sketch, sketchesDirOf, variantDirOf } from './sketch';
import { PlainResult, spawnPlain } from '@ethlete/cli-core/plain-output';

type GitCall = { args: string[]; input?: string };
type GitFlow<T> = Generator<GitCall, T, PlainResult>;

const runSync = <T>(target: string, flow: GitFlow<T>) => {
  let step = flow.next();

  while (!step.done)
    step = flow.next(spawnPlain(['git', ...step.value.args], { cwd: target, input: step.value.input }));

  return step.value;
};

const dirsOf = (product: ResolvedProduct) => [product.dir, ...(product.base ? [product.base.dir] : [])];

const below = (path: string, dir: string) => path === dir || path.startsWith(`${dir}${sep}`);

function* dirtyFilesFlow(product: ResolvedProduct): GitFlow<Map<string, string> | null> {
  const root = yield { args: ['rev-parse', '--show-toplevel'] };
  const status = yield {
    args: [
      '--no-optional-locks',
      'status',
      '--porcelain',
      '-z',
      '--no-renames',
      '--untracked-files=all',
      '--',
      ...dirsOf(product),
    ],
  };

  if (root.status !== 0 || status.status !== 0) return null;

  const top = realpathSync(root.stdout.trim());
  const files = status.stdout
    .split('\0')
    .filter((line) => /^.. /.test(line))
    .map((entry) => resolve(top, entry.slice(3)));
  const present = files.filter((file) => existsSync(file));
  const hashed =
    present.length > 0 ? yield { args: ['hash-object', '-w', '--stdin-paths'], input: present.join('\n') } : null;
  const hashes = hashed?.status === 0 ? hashed.stdout.trim().split('\n') : [];

  return new Map(files.map((file) => [file, hashes[present.indexOf(file)] ?? 'deleted']));
}

type Entries = Record<string, unknown>;

const entriesOf = (text: string): Entries | null => {
  try {
    const value: unknown = JSON.parse(text);

    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Entries) : null;
  } catch {
    return null;
  }
};

/**
 * HEAD's entries of a JSON file that was already dirty before the merge, with only the entries the merge changed taken
 * from the working tree; `null` when one of the three is not a JSON object.
 */
const ownEntriesOf = (texts: { head: string; before: string; work: string }) => {
  const [head, before, work] = [entriesOf(texts.head), entriesOf(texts.before), entriesOf(texts.work)];

  if (!head || !before || !work) return null;

  const changed = (key: string) => JSON.stringify(before[key]) !== JSON.stringify(work[key]);
  const own: Entries = {};

  for (const key of Object.keys(work)) {
    if (changed(key)) own[key] = work[key];
    else if (key in head) own[key] = head[key];
  }

  for (const key of Object.keys(head)) if (!(key in own) && !changed(key) && !(key in work)) own[key] = head[key];

  return `${JSON.stringify(own, null, 2)}\n`;
};

function* commitFilesFlow(options: { files: string[]; slug: string; subject: string }): GitFlow<PlainResult> {
  const { subject } = options;
  const files = [...options.files];
  const top = yield { args: ['rev-parse', '--show-toplevel'] };
  const changeset =
    top.status === 0 ? writeMergeChangeset({ top: realpathSync(top.stdout.trim()), files, slug: options.slug }) : null;

  if (changeset) files.push(changeset);

  const head = yield { args: ['rev-parse', 'HEAD'] };

  if (top.status === 0 && head.status === 0)
    openJournalOf()?.markCommit({
      top: realpathSync(top.stdout.trim()),
      head: head.stdout.trim(),
      subject,
      paths: files,
    });

  yield* approveWritesFlow(files);

  const added = yield { args: ['add', '--all', '--', ...files] };

  return added.status === 0 ? yield { args: ['commit', '-m', subject, '--', ...files] } : added;
}

function* commitChangedFlow(options: { files: string[]; slug: string; subject: string }): GitFlow<string | null> {
  const status = yield { args: ['--no-optional-locks', 'status', '--porcelain', '--', ...options.files] };

  if (status.status !== 0) return (status.stderr || status.stdout).trim();
  if (status.stdout.trim() === '') return null;

  const committed = yield* commitFilesFlow(options);

  return committed.status === 0 ? null : (committed.stderr || committed.stdout).trim();
}

function* commitFlow(options: {
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
  before: Map<string, string> | null;
  sketchDirs?: string[];
  extraFiles?: string[];
  pickedFiles?: string[];
  leftOut?: string[];
}): GitFlow<string | null> {
  const { product, sketch, before } = options;
  const after = yield* dirtyFilesFlow(product);

  if (!before || !after) return null;

  const productDir = realpathSync(product.dir);
  const sketches = sketchesDirOf(productDir);
  const held = [sketch.dir, ...(options.sketchDirs ?? [])].map((dir) =>
    resolve(productDir, relative(product.dir, dir)),
  );
  const rebasedDirs = held.filter((dir) => dir !== resolve(productDir, relative(product.dir, sketch.dir)));
  const tracked =
    rebasedDirs.length > 0 ? yield { args: ['ls-files', '-z', '--full-name', '--', ...rebasedDirs] } : null;
  const toplevel = rebasedDirs.length > 0 ? yield { args: ['rev-parse', '--show-toplevel'] } : null;
  const trackedFiles = new Set(
    tracked?.status === 0 && toplevel?.status === 0
      ? tracked.stdout
          .split('\0')
          .filter(Boolean)
          .map((file) => resolve(realpathSync(toplevel.stdout.trim()), file))
      : [],
  );
  const untrackedDrafts = new Set<string>();
  const files = [...after]
    .filter(([file, hash]) => before.get(file) !== hash)
    .map(([file]) => file)
    .filter((file) => !below(file, sketches) || held.some((dir) => below(file, dir)))
    .filter((file) => {
      const dir = rebasedDirs.find((candidate) => below(file, candidate));

      if (!dir || trackedFiles.has(file)) return true;

      untrackedDrafts.add(dir);

      return false;
    });

  options.leftOut?.push(...[...untrackedDrafts].map((dir) => resolve(product.dir, relative(productDir, dir))));

  if (files.length === 0) return null;

  const extra = [...(options.extraFiles ?? []), ...(options.pickedFiles ?? [])].filter((file) => !files.includes(file));

  const restore: { file: string; text: string }[] = [];

  for (const file of files) {
    const earlier = before.get(file);

    if (!file.endsWith('.json') || !earlier || earlier === 'deleted' || !existsSync(file)) continue;

    const root = yield { args: ['rev-parse', '--show-toplevel'] };
    const path = relative(realpathSync(root.stdout.trim()), file).split(sep).join('/');
    const head = yield { args: ['show', `HEAD:${path}`] };
    const blob = yield { args: ['cat-file', 'blob', earlier] };
    const text = readFileSync(file, 'utf8');
    const own =
      head.status === 0 && blob.status === 0
        ? ownEntriesOf({ head: head.stdout, before: blob.stdout, work: text })
        : null;

    if (own === null || own === text) continue;

    restore.push({ file, text });
    openJournalOf()?.keepAfter(file, text);
    writeDecisionFile(file, own);
  }

  const committed = yield* commitFilesFlow({
    files: [...files, ...extra],
    slug: `${sketch.target}-${options.variant}`,
    subject: `feat(repo): Merge ${sketch.target} variant ${options.variant} into ${product.name}`,
  });

  for (const { file, text } of restore) writeDecisionFile(file, text);

  if (committed.status === 0) return null;

  yield { args: ['reset', '--quiet', '--', ...files, ...extra] };

  return (committed.stderr || committed.stdout).trim() || `git exited with ${committed.status}`;
}

type CommitOptions = {
  target: string;
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
  before: Map<string, string> | null;
  sketchDirs?: string[];
  extraFiles?: string[];
  pickedFiles?: string[];
};

/**
 * The product files a merge of `variant` writes for each part of the variant, also those it leaves unchanged because
 * the working tree already holds the picked content; read before the merge removes the sketch folder.
 */
export const pickedFilesOf = (options: { product: ResolvedProduct; sketch: Sketch; variant: string }) => {
  const { product, sketch, variant } = options;
  const roots = [product.dir, ...(product.base ? [product.base.dir] : [])].map((dir) => realpathSync(dir));
  const files = partFilesOf(variantDirOf(sketch, variant)).parts.flatMap((part) =>
    filesBelow(dirname(part.file)).flatMap((file) => {
      const path = relative(dirname(part.file), file);
      const existing = roots
        .map((root) => resolve(root, part.layer, part.name, path))
        .find((candidate) => existsSync(candidate));

      return existing ? [existing] : [];
    }),
  );

  return [...new Set(files)];
};

/** The dirty files of the product's folders by absolute path, each with a hash of its content; `null` outside a git checkout. */
export const dirtyFilesOfSync = (options: { target: string; product: ResolvedProduct }) =>
  runSync(options.target, dirtyFilesFlow(options.product));

/**
 * Commits what a merge wrote into the product's folders - the files dirty now that were clean or different before,
 * the merged sketch's own deletion and what the merge's rebase wrote into `sketchDirs`, never another open sketch - as one commit, with a `none` changeset for each
 * workspace package they lie in when the checkout has a `.changeset` folder. Answers why git refused the commit, else
 * `null` (also outside a git checkout); a refused commit unstages what it staged and leaves the files to the caller.
 */
export const commitMergeResultSync = (options: CommitOptions) =>
  withProductLock(options.product.dir, () => {
    const leftOut: string[] = [];
    const result = runSync(options.target, commitFlow({ ...options, leftOut }));

    for (const dir of leftOut) console.log(`Left out of the merge commit, still untracked: ${dir}`);

    return result;
  });

/**
 * Commits `files` (absolute paths) alone as one commit with `subject`, with a `none` changeset like a merge commit, and
 * leaves every other staged or dirty file as it is. Answers why git refused, or `null` when committed or already clean.
 */
export const commitOwnFilesSync = (options: { target: string; files: string[]; slug: string; subject: string }) =>
  runSync(options.target, commitChangedFlow(options));
