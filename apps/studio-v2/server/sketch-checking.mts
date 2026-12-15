import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import {
  type ActionResult,
  mergedDirectionOf,
  notesOf,
  readJson,
  SDK_MERGED_DIR,
  SDK_PRODUCT,
  sketchDirOf,
  type SketchJson,
  writeFileMaking,
} from './sketch-actions.mts';
import { colourMergeUsersOf, sketchUsersOf, transitiveUsersOf } from './sketch-users.mts';
import { COLOURS_PART } from '../src/app/foundations.mts';

/** The folder that keeps the merging direction of a checking sketch as it was when its base changed. */
export const beforeFolderOf = (direction: string) => `${direction}.before`;

const DESIGN_IMPORT = /(['"])@design\/([\w-]+\/[\w-]+)\1/gu;

const tsFilesOf = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts'))
    .map((name) => join(dir, name));

/** The old base of a before: the merged part as it was and the merged parts using it, imported relatively. */
type OldBase = { productDir: string; part: string; oldPart: string; users: ReadonlySet<string> };

const keepOldBase = (before: string, { productDir, part, oldPart, users }: OldBase) => {
  const base = join(before, 'base');
  const keep = (from: string, name: string) => {
    if (existsSync(from) && readdirSync(from).length && !existsSync(join(base, name))) {
      cpSync(from, join(base, name), { recursive: true });
    }
  };

  keep(oldPart, part);
  for (const user of users) keep(join(productDir, user), user);

  for (const file of tsFilesOf(before)) {
    const source = readFileSync(file, 'utf8');
    const rewritten = source.replace(DESIGN_IMPORT, (whole, quote: string, name: string) => {
      if (!existsSync(join(base, name))) return whole;

      const path = relative(dirname(file), join(base, name, 'direction.component'));

      return `${quote}${path.startsWith('.') ? path : `./${path}`}${quote}`;
    });

    if (rewritten !== source) writeFileSync(file, rewritten);
  }
};

const keepBefore = (sketchDir: string, direction: string | undefined, oldBase: OldBase | null) => {
  if (!direction || !existsSync(join(sketchDir, direction))) return;

  const before = join(sketchDir, beforeFolderOf(direction));
  rmSync(before, { recursive: true, force: true });
  cpSync(join(sketchDir, direction), before, { recursive: true });
  if (oldBase) keepOldBase(before, oldBase);
};

/** The file in a checking sketch that holds the merged part's code diff, old to new. */
export const BASE_DIFF_FILE = 'base.diff';

const MAX_INLINE_DIFF = 6000;

export type MergedChange = { sketch: string; description?: string; notes: string[] };

export type CheckedPart = { part: string; at: string; change?: MergedChange };

export type PendingMerge = { change: MergedChange; partDir: string; before: string };

/**
 * Captures, before `sketch` is merged, what the change is (its direction's description and its notes) and a copy of
 * the part the merge replaces. Pass it to `markUsersChecking` after the merge.
 */
export const beforeMergeOf = (designRoot: string, product: string, sketch: string): PendingMerge | null => {
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const file = join(sketchDir, 'sketch.json');

  if (!existsSync(file)) return null;

  const json = readJson<SketchJson>(file);
  const part = json.target?.split('@')[0];

  if (!part) return null;

  const direction = mergedDirectionOf(sketchDir, json);
  const noteIds = new Set(json.change?.notes ?? []);
  const notes = notesOf(designRoot, product)
    .filter(
      ({ id, note }) =>
        noteIds.has(id) ||
        (!!json.createdAt && note.sketch?.target === json.target && note.sketch?.createdAt === json.createdAt),
    )
    .map(({ note }) => note.text)
    .filter(Boolean);
  const partDir = join(designRoot, product, ...(product === SDK_PRODUCT && json.sdkFor ? [SDK_MERGED_DIR] : []), part);
  const before = join(mkdtempSync(join(tmpdir(), 'studio-merge-')), 'before');

  mkdirSync(before);
  if (existsSync(partDir)) cpSync(partDir, before, { recursive: true });

  return {
    change: {
      sketch,
      ...(direction && json.variantInfo?.[direction]?.description
        ? { description: json.variantInfo[direction].description }
        : {}),
      notes,
    },
    partDir,
    before,
  };
};

const VARIANT_SELECTOR = /(['"]et-variant-[\w-]+)-[a-z]+(['"])/gu;

const withoutVariantKeys = (dir: string) => {
  for (const name of readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts'))) {
    const file = join(dir, name);
    writeFileSync(file, readFileSync(file, 'utf8').replace(VARIANT_SELECTOR, '$1$2'));
  }
};

const partDiffOf = ({ partDir, before }: PendingMerge) => {
  const root = join(before, '..');

  cpSync(before, join(root, 'old'), { recursive: true });
  cpSync(partDir, join(root, 'new'), { recursive: true });
  for (const side of ['old', 'new']) withoutVariantKeys(join(root, side));

  return spawnSync('git', ['diff', '--no-index', '--no-color', '--no-prefix', 'old', 'new'], {
    cwd: root,
    encoding: 'utf8',
  }).stdout;
};

/** Every merged part a checking sketch is checked for, in merge order. */
export const checkedPartsOf = ({ checkingFor }: SketchJson): CheckedPart[] =>
  checkingFor ? [checkingFor, ...(checkingFor.also ?? [])] : [];

export const needsThemeContrastRecheck = (json: SketchJson) =>
  json.deferredThemeContrast === true && checkedPartsOf(json).some(({ part }) => part === COLOURS_PART);

/**
 * The lines of the adapt work item that name what the merge changed: the change's description and notes, and the
 * part's diff, inline when short, else the path of the diff file.
 */
export const mergedChangeTextOf = (sketchDir: string, json: SketchJson) => {
  const changes = checkedPartsOf(json).flatMap(({ change }) => (change ? [change] : []));
  const diffFile = join(sketchDir, BASE_DIFF_FILE);
  const diff = existsSync(diffFile) ? readFileSync(diffFile, 'utf8') : '';

  return [
    ...changes.flatMap((change) => [
      ...(change.description ? [`The merged change: ${change.description}`] : []),
      ...(change.notes.length
        ? [`The user asked for it: ${change.notes.map((text) => JSON.stringify(text)).join('; ')}`]
        : []),
    ]),
    ...(diff.length > MAX_INLINE_DIFF
      ? [`The part's code diff, old to new, is in ${diffFile}: read it first.`]
      : diff
        ? [`The part's code diff, old to new:\n${diff.trimEnd()}`]
        : []),
  ].join('\n');
};

/**
 * Sets every ready open sketch of `product` that uses merged `mergedPart`, directly or through other merged parts,
 * to status 'checking', records the part in `checkingFor` and keeps a copy of its merging direction as the before of
 * the adaptation. A sketch already checking adds the part to `checkingFor.also` and keeps its before on the oldest
 * base. Skips the sketch `except`. Returns the ids of the sketches it changed.
 */
export const markUsersChecking = (
  designRoot: string,
  product: string,
  mergedPart: string,
  write: (file: string, content: string) => void = writeFileMaking,
  pending?: PendingMerge | null,
  except?: string,
) => {
  const diff = pending ? partDiffOf(pending) : '';
  const oldBase = pending
    ? {
        productDir: join(pending.partDir, ...mergedPart.split('/').map(() => '..')),
        part: mergedPart,
        oldPart: pending.before,
        users: transitiveUsersOf(designRoot, product, mergedPart),
      }
    : null;

  const users = [
    ...new Set([
      ...sketchUsersOf(designRoot, product, mergedPart).map(({ sketch }) => sketch),
      ...(mergedPart === COLOURS_PART ? colourMergeUsersOf(designRoot, product) : []),
    ]),
  ];

  const changed = users.flatMap((sketch) => {
    if (sketch === except) return [];

    const sketchDir = sketchDirOf(designRoot, product, sketch);
    const file = join(sketchDir, 'sketch.json');
    const json = readJson<SketchJson>(file);

    if (json.status !== 'ready' && json.status !== 'checking') return [];

    const checked: CheckedPart = {
      part: mergedPart,
      at: new Date().toISOString(),
      ...(pending ? { change: pending.change } : {}),
    };
    const direction = mergedDirectionOf(sketchDir, json) ?? undefined;
    const keptBefore = direction ? join(sketchDir, beforeFolderOf(direction)) : '';

    if (json.status === 'checking' && keptBefore && existsSync(keptBefore)) {
      if (oldBase) keepOldBase(keptBefore, oldBase);
    } else keepBefore(sketchDir, direction, oldBase);

    const diffFile = join(sketchDir, BASE_DIFF_FILE);
    const earlierDiff = json.status === 'checking' && existsSync(diffFile) ? readFileSync(diffFile, 'utf8') : '';
    if (diff) write(diffFile, earlierDiff + diff);

    write(
      file,
      JSON.stringify(
        {
          ...json,
          recheck: undefined,
          status: 'checking',
          checkingFor:
            json.status === 'checking' && json.checkingFor
              ? { ...json.checkingFor, also: [...(json.checkingFor.also ?? []), checked] }
              : checked,
        },
        null,
        2,
      ) + '\n',
    );

    return [sketch];
  });

  if (pending) rmSync(join(pending.before, '..'), { recursive: true, force: true });

  return changed;
};

/**
 * Takes the user's "Gesehen, wieder bereit" on a checking sketch an agent adapted: the sketch is ready again and drops
 * its recheck and its kept before; Studio saves the new case fingerprints as its base on the next render.
 */
export const markAdaptationSeen = (
  designRoot: string,
  product: string,
  sketch: string,
  write: (file: string, content: string) => void = writeFileMaking,
): ActionResult => {
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const file = join(sketchDir, 'sketch.json');

  if (!existsSync(file)) return { ok: false, reason: 'Kein Sketch.' };

  const json = readJson<SketchJson>(file);

  if (json.status !== 'checking' || !json.recheck?.adaptedAt)
    return { ok: false, reason: 'Der Agent hat den Sketch noch nicht angepasst.' };

  const direction = mergedDirectionOf(sketchDir, json);
  if (direction) rmSync(join(sketchDir, beforeFolderOf(direction)), { recursive: true, force: true });
  rmSync(join(sketchDir, BASE_DIFF_FILE), { force: true });

  write(file, JSON.stringify({ ...json, status: 'ready', recheck: undefined, checkingFor: undefined }, null, 2) + '\n');

  return { ok: true };
};
