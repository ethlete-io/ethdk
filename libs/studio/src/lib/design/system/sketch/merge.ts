import { writeDesignFile } from '../design-file';
import { gitStatusOf } from '../../git-reader';
import { spawnPlain } from '@ethlete/cli-core/plain-output';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'fs';
import { dirname, relative, resolve } from 'path';
import { DESIGN_DIR, DesignConfig, readConfig } from '../../design-config';
import { lintGateLinesOf, variantLintFilesOf } from '../../design-lint';
import { checkSystem, lineOf, ruleLinesOf } from '../check-system';
import { ruleBaselineFileOf, withBaselineShrink } from '../rule-baseline';
import { withMergeTypecheckState } from '../system-tsconfig';
import { orphanPartsOf } from '../rules/orphan-part';
import { addressSketchComments, resolveSketchEndComments } from '../comments/comment';
import { ASSETS_FOLDER, filesBelow } from '../assets';
import { fixturesOf, partFilesOf } from '../product';
import { isBuiltInBase } from '../base';
import { forgetUnnamedActions } from '../part-ready';
import { partKeyOf, ResolvedPart, ResolvedProduct, resolveProduct } from '../resolve-product';
import { rebaseAfterMerge } from './after-merge';
import { conflictsOf, partHashHolds } from './baseline';
import { prettierBinOf } from '@ethlete/cli-core/prettier';
import { withProductLock } from '../product-lock';
import { journaled, noteWrite } from '../write-journal';
import { carryShared, productSharedChangesOf, sharedPlanOf } from './merge-shared';
import { EDIT_OLD } from './edit-sketch';
import {
  EDIT_SKETCH,
  forgetMerged,
  MergeDecision,
  recordMerged,
  rerecordChangedMerged,
  unchangedMergedOf,
  isEditSketch,
} from './merged-parts';
import { overlaySketch } from './overlay';
import { dropAtRest } from './override-round-one';
import { madeByOf, noteOf, withMadeBy, withNote } from './part-definition';
import { staleEmbeddedOf } from './stale-base';
import { CleanCopy, cleanCopyOf, contentsBelow } from './clean-copy';
import { subSketchFilesOf, subSketchMergeRefusalOf, unapprovedSubSketchesRefusalOf } from './sub-sketches';
import {
  authorsOf,
  clearSketchReport,
  rebaseOutsideImports,
  removeSketchDir,
  rejectedProblemOf,
  Sketch,
  sketchesDirOf,
  variantDirOf,
  variantSharedDirOf,
} from './sketch';

const replace = (entries: { from: string | null; to: string }[]) => {
  for (const { from, to } of entries) {
    rmSync(to, { recursive: true, force: true });

    if (from === null) continue;

    mkdirSync(dirname(to), { recursive: true });
    cpSync(from, to, { recursive: true });
  }
};

const changesOf = (before: Map<string, Buffer>, after: Map<string, Buffer>) => {
  const changes = new Map<string, Buffer | null>();

  for (const [file, content] of after) if (!before.get(file)?.equals(content)) changes.set(file, content);
  for (const file of before.keys()) if (!after.has(file)) changes.set(file, null);

  return changes;
};

const pruneEmptyDirs = (dir: string) => {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return;

  for (const name of readdirSync(dir)) pruneEmptyDirs(resolve(dir, name));

  if (readdirSync(dir).length === 0) rmSync(dir, { recursive: true, force: true });
};

const pickOf = (sketch: Sketch) => {
  const decision = sketch.decision;

  if (decision?.kind !== 'pick')
    return `${sketch.target} has no pick - the user picks a variant in Studio before a merge`;
  if (!sketch.variants.includes(decision.variant))
    return `${sketch.target} has no variant "${decision.variant}", the one picked - it has ${sketch.variants.join(', ') || 'none'}`;

  return { variant: decision.variant, at: decision.decidedAt };
};

type NotedTarget = {
  key: string;
  targetDir: string;
  noteFile: string;
  inherited: ResolvedPart | null;
  noted: string;
};

const notedTargetOf = (options: {
  sketch: Sketch;
  variant: string;
  parts: { layer: string; name: string; file: string }[];
  product: ResolvedProduct;
  root: string;
  key: string;
  note?: string;
  replaceNote?: boolean;
}): NotedTarget | string => {
  const { sketch, variant, parts, product, root, key, note, replaceNote } = options;
  const name = key.split('/')[1] ?? '';
  const targetDir = resolve(root, key);
  const noteFile = resolve(targetDir, `${name}.ts`);
  const carried = parts.find((part) => partKeyOf(part) === key)?.file;
  const inherited =
    carried || existsSync(noteFile) ? null : (product.parts.find((part) => partKeyOf(part) === key) ?? null);
  const held = carried ?? (inherited ? inherited.file : noteFile);

  if (!existsSync(held)) return `variant "${variant}" holds no ${key}, and the product has no ${key} to carry the note`;

  const source = readFileSync(held, 'utf8');
  const variantNote = sketch.variantInfo[variant]?.note;
  const newNote = (replaceNote ? note?.trim() : undefined) || (noteOf(source)?.trim() === '' ? variantNote : undefined);
  const withNewNote = newNote ? withNote(source, newNote) : source;
  const authors = isEditSketch(sketch) && variant === EDIT_OLD ? [] : authorsOf(sketch, variant);
  const madeBy = [...new Set([...madeByOf(source), ...authors])];
  const noted = withNewNote === null || madeBy.length === 0 ? withNewNote : withMadeBy(withNewNote, madeBy);

  if (noted === null) return `${held} holds no definePart({ note: '…' }) to set the note on`;

  return { key, targetDir, noteFile, inherited, noted };
};

/** The parts of `keys` the merge writes into the product's base instead of the product. */
const baseKeysOf = (options: { product: ResolvedProduct; sketch: Sketch; keys: string[] }) => {
  const { product, sketch, keys } = options;

  return keys.filter((key) => {
    const origin = product.parts.find((part) => partKeyOf(part) === key)?.origin;

    return sketch.merge === 'into-base'
      ? origin === 'base' || origin === 'overridden'
      : sketch.merge !== 'override' && origin === 'base';
  });
};

/**
 * Why a merge did nothing; `changed` names the parts a rebase must take in, `[]` when the sketch records no baseline;
 * `findings` holds the check's lines when the check failed after the merge.
 */
export type MergeRefusal = { reason: string; changed?: string[]; findings?: string[]; dirty?: string[] };

const formatFiles = (target: string, files: string[]) => {
  const bin = prettierBinOf(target);

  if (!bin || files.length === 0) return;

  const formatted = spawnPlain(
    [process.execPath, bin, '--write', '--ignore-unknown', '--log-level', 'warn', ...files],
    {
      cwd: target,
    },
  );

  if (formatted.error || formatted.status !== 0)
    console.warn(`Could not format the merged files: ${(formatted.stderr || formatted.error?.message || '').trim()}`);
};

const dirtyAmongOf = (options: { target: string; paths: string[] }) => {
  if (options.paths.length === 0) return [];

  const root = gitStatusOf(['rev-parse', '--show-toplevel'], { cwd: options.target });
  const status = gitStatusOf(['status', '--porcelain', '-z', '--untracked-files=all', '--', ...options.paths], {
    cwd: options.target,
  });

  if (root.status !== 0 || status.status !== 0) return [];

  const top = root.stdout.trim();
  const realTarget = realpathSync(options.target);
  const entries = status.stdout.split('\0').filter(Boolean);
  const files = entries.flatMap((entry, index) =>
    /^[RC]/.test(entry) ? [entry.slice(3)] : /^[RC]/.test(entries[index - 1] ?? '') ? [] : [entry.slice(3)],
  );

  return [...new Set(files.map((file) => relative(realTarget, resolve(top, file))))];
};

const typeErrorFilesOf = (options: { target: string; failures: string[] }) =>
  options.failures
    .filter((line) => line.startsWith('TYPE-ERROR'))
    .flatMap((line) =>
      [...line.matchAll(/^(\S+?)\(\d+,\d+\): error TS/gm)].map((match) => resolve(options.target, match[1] ?? '')),
    );

const withPrintedErrors = (run: () => number) => {
  const failures: string[] = [];
  const printError = console.error;

  console.error = (...args: unknown[]) => {
    failures.push(args.map(String).join(' '));
    printError(...args);
  };

  try {
    return { code: run(), failures };
  } finally {
    console.error = printError;
  }
};

type MergeOptions = {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  note?: string;
  replaceNote?: boolean;
  author?: string;
  decidedBy?: string;
  deferRebase?: boolean;
  subTargets?: string[];
};

type CheckedMerge = {
  mergedKeys: string[];
  baseKeys: string[];
  removedKeys: string[];
  mergedParts: string[];
  touchesShared: boolean;
  replaced: string[];
  changes: Map<string, Buffer | null>;
};

const checkedMergeOf = (options: MergeOptions & { variant: string }): string | MergeRefusal | CheckedMerge => {
  const { target, config, product, sketch, note, replaceNote, variant } = options;
  const dir = variantDirOf(sketch, variant);
  const { parts, problems } = partFilesOf(dir);

  if (problems.length > 0) return problems.map((problem) => `${problem.file}: ${problem.message}`).join('\n');

  const shared = sharedPlanOf({ sketch, variant, parts, product, subTargets: options.subTargets });

  if (typeof shared === 'string') return shared;

  const fixtures = fixturesOf(dir);

  if (!sketch.baseline)
    return {
      reason: `${sketch.target} records no baseline of the product - compare each variant with the product, then run sketch rebase ${sketch.target}`,
      changed: [],
    };

  const conflicts = [
    ...new Set([
      ...conflictsOf({ product, baseline: sketch.baseline, parts, fixtures: fixtures !== null }),
      ...staleEmbeddedOf({ product, sketch, variants: [variant] }),
    ]),
  ];

  if (conflicts.length > 0)
    return {
      reason: `${conflicts.join(', ')} changed in the product since the sketch on ${sketch.target} was created - bring variant "${variant}" up to date, then run sketch rebase ${sketch.target}`,
      changed: conflicts,
    };

  const mergedKeys = [...new Set([...sketch.targets, ...parts.map(partKeyOf)])];
  const baseKeys = baseKeysOf({ product, sketch, keys: mergedKeys });
  const base = product.base;

  if (baseKeys.length > 0 && (!base || isBuiltInBase(product.config.base ?? '')))
    return `${baseKeys.join(', ')} comes from the built-in base ${product.config.base} - only a sketch opened with --override merges it, as a product copy`;

  const rootOf = (key: string) => (base && baseKeys.includes(key) ? base.dir : product.dir);
  const removedKeys = baseKeys.filter(
    (key) => product.parts.find((part) => partKeyOf(part) === key)?.origin === 'overridden',
  );
  const notedTargets: NotedTarget[] = [];

  for (const key of sketch.targets) {
    const noted = notedTargetOf({ sketch, variant, parts, product, root: rootOf(key), key, note, replaceNote });

    if (typeof noted === 'string') return noted;

    notedTargets.push(noted);
  }

  const assetFiles = filesBelow(resolve(dir, ASSETS_FOLDER));
  const sharedChanges = productSharedChangesOf({ sketch, variant, product });

  const baseProduct =
    base && baseKeys.length > 0 && base.configFile === product.configFile && config.products?.[base.name]
      ? resolveProduct({ target, name: base.name, config: base.config })
      : null;
  const known = [...ruleLinesOf(target, product), ...(baseProduct ? ruleLinesOf(target, baseProduct) : [])];
  const newKeys = mergedKeys.filter((key) => !existsSync(resolve(rootOf(key), key)));

  const entries = [
    ...notedTargets.flatMap(({ inherited, targetDir }) =>
      inherited ? [{ from: dirname(inherited.file), to: targetDir }] : [],
    ),
    ...parts.map((part) => ({ from: dirname(part.file), to: resolve(rootOf(partKeyOf(part)), part.layer, part.name) })),
    ...removedKeys.map((key) => ({ from: null, to: resolve(product.dir, key) })),
    ...(fixtures ? [{ from: fixtures, to: resolve(product.dir, 'fixtures.ts') }] : []),
    ...assetFiles.map((file) => ({
      from: file,
      to: resolve(product.dir, ASSETS_FOLDER, relative(resolve(dir, ASSETS_FOLDER), file)),
    })),
    ...sharedChanges,
  ];
  const replaced = entries.map(({ to }) => to);
  const touched = [
    ...new Set([
      ...replaced,
      ...mergedKeys.map((key) => resolve(rootOf(key), key)),
      ruleBaselineFileOf(product),
      ...(baseProduct ? [ruleBaselineFileOf(baseProduct)] : []),
    ]),
  ];
  const before = contentsBelow(touched);
  const dependents =
    assetFiles.length > 0 || sharedChanges.length > 0 ? unchangedMergedOf({ product, except: mergedKeys }) : [];

  replace(entries);

  for (const { noteFile, noted } of notedTargets) writeDesignFile(noteFile, noted);

  for (const part of parts)
    rebaseOutsideImports({
      dir: resolve(rootOf(partKeyOf(part)), part.layer, part.name),
      from: dirname(part.file),
      within: sketch.dir,
    });

  for (const { targetDir, paths } of shared.carry) {
    const key = relative(product.dir, targetDir);

    carryShared({ sketch, variant, targetDir: resolve(rootOf(key), key), paths, product });
  }

  rerecordChangedMerged({ product, before: dependents });

  const merged = resolveProduct({ target, name: product.name, config: product.config });

  const newParts = orphanPartsOf(merged)
    .filter((problem) => newKeys.includes(problem.part ?? ''))
    .map((problem) => lineOf(target, problem));

  const checked = [product.name, ...(baseProduct ? [baseProduct.name] : [])];

  const { code, failures } = withPrintedErrors(() =>
    withBaselineShrink(mergedKeys, () => checkSystem({ target, config, products: checked, known, newParts })),
  );

  if (code !== 0) {
    const changed = [
      ...mergedKeys.map((key) => resolve(rootOf(key), key)),
      ...sharedChanges.map(({ to }) => to),
      ...(fixtures ? [resolve(product.dir, 'fixtures.ts')] : []),
      resolve(product.dir, ASSETS_FOLDER),
    ];
    const typeErrors = typeErrorFilesOf({ target, failures });
    const outside = typeErrors.filter((file) => !changed.some((path) => file === path || file.startsWith(`${path}/`)));

    if (outside.length > 0 && outside.length === typeErrors.length)
      return {
        reason: `product broken outside this sketch: ${[...new Set(outside.map((file) => relative(target, file)))].join(', ')} - the merge of ${sketch.target} variant "${variant}" did not change it, the product's old files are back, the sketch stays`,
        findings: failures,
      };

    return {
      reason: `the check failed after the merge of ${sketch.target} variant "${variant}" - the product's old files are back, the sketch stays`,
      findings: failures,
    };
  }

  const written = [
    ...mergedKeys.flatMap((key) => filesBelow(resolve(rootOf(key), key))),
    ...sharedChanges.map(({ to }) => to),
    ...(fixtures ? [resolve(product.dir, 'fixtures.ts')] : []),
    ...assetFiles.map((file) => resolve(product.dir, ASSETS_FOLDER, relative(resolve(dir, ASSETS_FOLDER), file))),
  ];
  formatFiles(target, [...new Set(written)]);

  return {
    mergedKeys,
    baseKeys,
    removedKeys,
    mergedParts: [
      ...new Set([...notedTargets.flatMap((entry) => (entry.inherited ? [entry.key] : [])), ...parts.map(partKeyOf)]),
    ],
    touchesShared: assetFiles.length > 0 || sharedChanges.length > 0,
    replaced,
    changes: changesOf(before, contentsBelow(touched)),
  };
};

const recordMergedSplit = (options: {
  product: Parameters<typeof recordMerged>[0]['product'];
  parts: string[];
  targets: string[];
  decision: MergeDecision;
}) => {
  const { product, parts, targets, decision } = options;
  const decided = parts.filter((part) => targets.includes(part));
  const carried = parts.filter((part) => !targets.includes(part));

  if (decided.length > 0) recordMerged({ product, parts: decided, decision });
  if (carried.length > 0) recordMerged({ product, parts: carried });
};

const clonedDirsOf = (options: { target: string; product: ResolvedProduct }) => {
  const { product } = options;
  const base = product.base && !isBuiltInBase(product.config.base ?? '') ? [product.base.dir] : [];

  return [resolve(options.target, DESIGN_DIR), ...base];
};

const applyMerge = (options: { copy: CleanCopy; checked: CheckedMerge }) => {
  const { copy, checked } = options;

  for (const [file, content] of checked.changes) {
    const into = copy.inCheckout(file);

    noteWrite(into);

    if (content === null) {
      rmSync(into, { force: true });
      continue;
    }

    mkdirSync(dirname(into), { recursive: true });
    writeFileSync(into, content);
  }

  for (const path of checked.replaced) {
    const into = copy.inCheckout(path);

    noteWrite(into);

    if (existsSync(path)) pruneEmptyDirs(into);
    else rmSync(into, { recursive: true, force: true });
  }
};

/** The checkout folder of the part an edit sketch replaces: its uncommitted edit is the sketch's own `new` variant, not a foreign edit. */
const editedPartDirOf = (options: { product: ResolvedProduct; sketch: Sketch }) => {
  if (options.sketch.target !== `${partKeyOf(options.sketch)}@${EDIT_SKETCH}`) return null;

  const part = options.product.parts.find((candidate) => partKeyOf(candidate) === partKeyOf(options.sketch));

  return part ? dirname(part.file) : null;
};

const isInside = (dir: string, path: string) => path === dir || path.startsWith(`${dir}/`);

const uncommittedBaseOf = (options: { product: ResolvedProduct; sketch: Sketch; changed: string[] }) =>
  options.changed.filter((key) => {
    const part = options.product.parts.find((candidate) => partKeyOf(candidate) === key);

    return (
      part !== undefined &&
      partHashHolds({ product: options.product, dir: dirname(part.file), hash: options.sketch.baseline?.[key] })
    );
  });

const commitOrderRefusalOf = (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  refusal: MergeRefusal;
}): MergeRefusal => {
  const { sketch, refusal } = options;
  const changed = refusal.changed ?? [];
  const uncommitted = uncommittedBaseOf({ ...options, changed });

  if (uncommitted.length === 0) return refusal;

  const rest = changed.filter((key) => !uncommitted.includes(key));
  const restLine =
    rest.length > 0
      ? `; ${rest.join(', ')} also changed since the sketch was created - bring it up to date, then run sketch rebase ${sketch.target}`
      : '';

  return {
    reason: `${uncommitted.join(', ')} holds uncommitted changes that ${sketch.target} was drawn on, and a merge checks against HEAD - commit ${uncommitted.join(', ')} first, then merge ${sketch.target}${restLine}`,
    changed,
  };
};

/** Why `sketch` cannot be merged as it stands - not ready, an unapproved sub-sketch, no valid pick, or a rejected pick - or `null` when it can. */
export const mergeRefusalOf = (options: { product: ResolvedProduct; sketch: Sketch }) => {
  const { product, sketch } = options;
  const sub = subSketchMergeRefusalOf(sketch);

  if (sub) return sub;
  if (sketch.status !== 'ready')
    return `${sketch.target} is ${sketch.status} - mark it ready before a merge: design sketch ready ${sketch.target} --by <model id> --product ${product.name}`;

  const waiting = unapprovedSubSketchesRefusalOf({ product, sketch });

  if (waiting) return waiting;

  const pick = pickOf(sketch);

  if (typeof pick === 'string') return pick;

  const clash = subSketchFilesOf({ product, sketch, variant: pick.variant });

  if (typeof clash === 'string') return clash;

  const lent = overlaySketch({ product, sketch, variant: pick.variant }).borrowed;

  if (lent.length > 0)
    return `${sketch.target} variant ${pick.variant} uses ${lent.map(({ part, sketch: from }) => `${part} from the open sketch on ${from}`).join(', ')} - merge that sketch first`;

  return rejectedProblemOf(sketch, pick.variant);
};

/** Ports and rebases the other open sketches the merge of `sketch` made stale; answers one line per sketch and their folders. */
export const rebaseOthersAfterMerge = (options: { target: string; product: ResolvedProduct; sketch: Sketch }) =>
  rebaseAfterMerge({
    target: options.target,
    product: resolveProduct({ target: options.target, name: options.product.name, config: options.product.config }),
    merged: options.sketch.targets,
    before: options.sketch.baseline ?? {},
  });

const overlayApprovedSubSketches = (options: {
  into: { sketch: Sketch; variant: string };
  subSketches: Exclude<ReturnType<typeof subSketchFilesOf>, string>;
}) => {
  const { sketch, variant } = options.into;
  const variantDir = variantDirOf(sketch, variant);
  const copyTo = (dir: string, files: { path: string; file: string }[]) => {
    for (const { path, file } of files) {
      mkdirSync(dirname(resolve(dir, path)), { recursive: true });
      cpSync(file, resolve(dir, path));
    }
  };

  for (const { sub, shared, assets } of options.subSketches) {
    for (const part of partFilesOf(variantDirOf(sub.sketch, sub.approval.variant)).parts) {
      const into = resolve(variantDir, part.layer, part.name);

      rmSync(into, { recursive: true, force: true });
      cpSync(dirname(part.file), into, { recursive: true });
    }

    copyTo(variantSharedDirOf(sketch, variant), shared);
    copyTo(resolve(variantDir, ASSETS_FOLDER), assets);
  }
};

const mergeOrReason = (options: MergeOptions): string[] | string | MergeRefusal => {
  const { target, product, sketch, note, author } = options;

  const refused = mergeRefusalOf({ product, sketch });

  if (refused !== null) return refused;

  const pick = pickOf(sketch);

  if (typeof pick === 'string') return pick;

  const { variant } = pick;

  dropAtRest(sketch, [variant]);

  const unlinted = lintGateLinesOf({ target, productDir: product.dir, files: variantLintFilesOf(sketch, [variant]) });

  if (unlinted.length > 0)
    return {
      reason: `${unlinted.join('\n')}\n${sketch.target} variant ${variant} adds lint warnings - fix them before a merge`,
      findings: unlinted,
    };

  const decision = { variant, decidedBy: options.decidedBy ?? 'user', at: pick.at };

  const copy = cleanCopyOf({ target, cloned: clonedDirsOf({ target, product }) });

  try {
    const config = readConfig(copy.root) ?? options.config;
    const entry = config.products?.[product.name];

    if (!entry) return `${product.name} is not in the committed config.json - commit it before a merge`;

    const copied = resolveProduct({ target: copy.root, name: product.name, config: entry });
    const copiedSketch = { ...sketch, dir: copy.inCopy(sketch.dir) };

    rmSync(sketchesDirOf(copied.dir), { recursive: true, force: true });
    cpSync(sketch.dir, copiedSketch.dir, { recursive: true });

    const subSketchFiles = subSketchFilesOf({ product, sketch, variant });

    if (typeof subSketchFiles === 'string') return subSketchFiles;

    const subSketches = subSketchFiles.map(({ sub }) => sub);

    overlayApprovedSubSketches({ into: { sketch: copiedSketch, variant }, subSketches: subSketchFiles });

    const edited = editedPartDirOf({ product, sketch });

    if (edited) {
      rmSync(copy.inCopy(edited), { recursive: true, force: true });
      cpSync(edited, copy.inCopy(edited), { recursive: true });
    }

    const checked = withMergeTypecheckState({ target, copy: copy.root }, () =>
      checkedMergeOf({
        ...options,
        target: copy.root,
        config,
        product: copied,
        sketch: copiedSketch,
        variant,
        subTargets: subSketches.flatMap(({ sketch: sub }) => sub.targets),
      }),
    );

    if (typeof checked === 'string') return checked;
    if ('reason' in checked) return commitOrderRefusalOf({ product, sketch, refusal: checked });

    const dirty = dirtyAmongOf({
      target,
      paths: [...checked.replaced, ...checked.changes.keys()]
        .map((path) => copy.relativeOf(copy.inCheckout(path)))
        .filter((path) => !edited || !isInside(copy.relativeOf(edited), path)),
    });

    if (dirty.length > 0)
      return {
        reason: `the merge of ${sketch.target} would overwrite uncommitted edits - commit or revert them first: ${dirty.join(', ')}`,
        dirty,
      };

    const { mergedKeys, baseKeys, removedKeys } = checked;
    const untouched = checked.touchesShared ? unchangedMergedOf({ product, except: mergedKeys }) : [];

    withProductLock(product.dir, () => {
      applyMerge({ copy, checked });

      const subTargets = subSketches.flatMap(({ sketch: sub }) => sub.targets);
      const productKeys = mergedKeys.filter((key) => !baseKeys.includes(key));

      recordMergedSplit({
        product,
        parts: productKeys.filter((key) => !subTargets.includes(key)),
        targets: sketch.targets,
        decision,
      });

      for (const { sketch: sub, approval } of subSketches)
        recordMerged({
          product,
          parts: sub.targets.filter((key) => productKeys.includes(key)),
          decision: {
            variant: approval.variant,
            decidedBy: approval.agentPick && approval.by ? approval.by : 'user',
            at: approval.decidedAt,
          },
        });

      if (product.base && baseKeys.length > 0) {
        recordMergedSplit({
          product: { dir: product.base.dir, base: null },
          parts: baseKeys,
          targets: sketch.targets,
          decision,
        });
        forgetMerged({ productDir: product.dir, parts: removedKeys });
      }

      forgetUnnamedActions({ product, parts: checked.mergedParts, declared: sketch.readyActions?.[variant] });

      const alsoChanged = rerecordChangedMerged({ product, before: untouched });

      if (alsoChanged.length > 0) console.log(`Asset or shared/ change also updates: ${alsoChanged.join(', ')}`);

      resolveSketchEndComments({
        sketch,
        parts: mergedKeys,
        note: `resolved by the merge of ${sketch.target} variant ${variant}`,
      });
      addressSketchComments({ sketch, reason: 'merge', author, note });
      removeSketchDir(sketch.dir);
      clearSketchReport({ checkout: target, sketch });

      for (const { sketch: sub, approval } of subSketches) {
        resolveSketchEndComments({
          sketch: sub,
          parts: sub.targets,
          note: `resolved by the merge of ${sketch.target} with ${sub.target} variant ${approval.variant}`,
        });
        addressSketchComments({ sketch: sub, reason: 'merge', author, note });
        removeSketchDir(sub.dir);
        clearSketchReport({ checkout: target, sketch: sub });
      }
    });

    if (!options.deferRebase)
      rebaseOthersAfterMerge({ target, product, sketch }).lines.forEach((line) => console.log(line));

    return checked.mergedParts;
  } finally {
    copy.drop();
  }
};

/**
 * Merges the variant the user picked in a ready sketch into the product: copies each part it holds
 * over the product's - a part the product takes from its base over the base's, unless the sketch was opened with
 * `override`; `into-base` also removes the product copy and its `merged.json` entry - keeps the target's note (replaces it with `note`
 * only with `replaceNote`; an empty one takes the variant note) and sets `madeBy` (the file's own plus the variant's authors) on the target, runs the check
 * records each merged part's hash in `merged.json`, with the pick (variant, `decidedBy` - default `user` - and when), and deletes the sketch. With `override`, a target the product only takes from its base is copied into the product first. All of this
 * runs in a clean copy of HEAD plus the sketch; only the result reaches the checkout, and a result that would overwrite
 * a file with uncommitted edits refuses with that file in `dirty`. When the check fails, the checkout and the sketch stay as they were. Each file in the variant's `assets/` goes into the product's `assets/`. A file of the sketch's `shared/` folder whose path the product's `shared/` holds
 * replaces it there; the rest goes into the target's folder when the target imports it, with its `@shared/` imports made relative; any other part that imports it stops the merge. Otherwise the addressed comments on its variants, and those on the merged parts that have no sketch, are resolved, and the open ones on its variants are addressed, by `author` or the user. Refuses without a
 * pick, and when a part the variant replaces changed in the product since the sketch's baseline. Answers with the merged part keys, or with why nothing was merged - and, when a rebase
 * would let it, the parts that changed (`[]` without a baseline). A parent merges only once each of its sub-sketches is approved,
 * and then writes each approved variant's parts, `shared/` and asset changes too, records them with their approval and deletes the
 * sub-sketches; two of the sketches changing one `shared/` or asset file differently refuse the merge.
 */
export const mergeSketch = (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  note?: string;
  replaceNote?: boolean;
  author?: string;
  decidedBy?: string;
  deferRebase?: boolean;
}): string[] | MergeRefusal => {
  const merged = mergeOrReason(options);

  return typeof merged === 'string' ? { reason: merged } : merged;
};

/** Deletes a sketch with all its variants and resolves the addressed comments on them and marks the open ones addressed, by `author` or the user. */
export const discardSketch = (options: { target: string; sketch: Sketch; author?: string }): string | null => {
  const { target, sketch } = options;
  const productDir = resolve(sketch.dir, '..', '..');

  journaled({ productDir, root: target, label: `discard of ${sketch.target}` }, () =>
    withProductLock(productDir, () => {
      resolveSketchEndComments({ sketch, note: `resolved by the discard of ${sketch.target}` });
      addressSketchComments({ sketch, reason: 'discard', author: options.author });
      removeSketchDir(sketch.dir);
      clearSketchReport({ checkout: target, sketch });
    }),
  );

  return null;
};
