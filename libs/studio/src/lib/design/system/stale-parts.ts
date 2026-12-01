import { git as gitText } from '../git-reader';
import { dirname, relative, resolve, sep } from 'path';
import { appFilesOf } from './app-files';
import {
  changedDesignFilesOf,
  designHashOf,
  DesignHash,
  designHolds,
  HashRecord,
  legacyHolds,
  recordHolds,
} from './design-hash';
import { partOwnerOf } from './inventory-approval';
import { READY_FILE, readReady, readReadyEntries } from './part-ready';
import { withProductLock } from './product-lock';
import { changedAppFilesOf, doneParts } from './part-task';
import { IMPLEMENTED_FILE, readImplemented, readLegacyImplemented } from './implemented-record';
import { linkedComponentOf } from './sketch/part-definition';
import {
  addedBaselineEntriesOf,
  baselineLineOf,
  driftPinOf,
  implementationBaselineFileOf,
  readImplementationBaseline,
} from './implementation-baseline';
import { Problem } from './problem';
import { repoRootOf } from './reachable-files';
import { writeStampFile } from './stamp-files';
import { partKeyOf, ResolvedPart, ResolvedProduct } from './resolve-product';

export const UNLISTED_FILES = 'files unknown: recorded before file lists';

/**
 * A recorded or done part whose design or app files moved since its records, with the changed paths of each side;
 * `port` holds the design files that moved since the implemented record but not since the check record.
 */
export type StalePart = { part: string; design: string[]; app: string[]; port: string[] };

const changedSinceOf = (record: HashRecord, now: DesignHash) =>
  recordHolds(record, now) ? [] : record.files ? changedDesignFilesOf(record.files, now) : [UNLISTED_FILES];

const portOf = (options: {
  implemented: HashRecord;
  ready: HashRecord | undefined;
  now: DesignHash;
  design: string[];
}) => {
  const { implemented, ready, now, design } = options;

  if (implemented.hash === ready?.hash || designHolds(implemented.hash, now) || legacyHolds(implemented.hash, now)) {
    return [];
  }

  return changedDesignFilesOf(implemented.files ?? {}, now)
    .filter((file) => !design.includes(file))
    .sort((a, b) => a.localeCompare(b));
};

const partsOf = (product: ResolvedProduct, only?: string) =>
  product.parts.filter((part) => !only || partKeyOf(part) === only);

/**
 * The parts with a check record or an implemented record whose design hash moved since the check record or the
 * implemented record, or whose app component files moved since the implemented record.
 */
export const stalePartsOf = (options: { product: ResolvedProduct; only?: string }): StalePart[] =>
  partsOf(options.product, options.only).flatMap((resolved) => {
    const { product } = options;
    const part = partKeyOf(resolved);
    const { dir } = partOwnerOf({ product, part: resolved });
    const ready = readReady(dir)[part];
    const implemented = readImplemented(dir)[part];

    if (!ready && !implemented) return [];

    const now = designHashOf({ product, part: resolved });
    const design = (ready ? changedSinceOf(ready, now) : []).sort((a, b) => a.localeCompare(b));
    const app = implemented ? changedAppFilesOf({ product, part, record: implemented }) : [];
    const port = implemented ? portOf({ implemented, ready, now, design }) : [];

    return design.length > 0 || app.length > 0 || port.length > 0 ? [{ part, design, app, port }] : [];
  });

export const staleLineOf = (product: string, stale: StalePart) =>
  `STALE ${product} ${stale.part}: ${[
    stale.design.length > 0 ? `design ${stale.design.join(', ')}` : '',
    stale.app.length > 0 ? `app ${stale.app.join(', ')}` : '',
    stale.port.length > 0 ? `port ${stale.port.join(', ')} - run design task ${stale.part}` : '',
  ]
    .filter(Boolean)
    .join('; ')}`;

const notDoneReasonOf = (stale: StalePart | undefined) =>
  [
    stale && (stale.design.length > 0 || stale.port.length > 0) ? 'design moved' : '',
    stale && stale.app.length > 0 ? 'app files changed' : '',
  ]
    .filter(Boolean)
    .join(', ') || 'no holding check record';

/**
 * The non-foundation parts with an implemented record, which `compare --all` compares, and those of them that are not
 * done, each with why.
 */
export const allComparePartsOf = (product: ResolvedProduct) => {
  const parts = product.parts
    .filter(
      (resolved) =>
        resolved.layer !== 'foundations' &&
        !!readImplemented(partOwnerOf({ product, part: resolved }).dir)[partKeyOf(resolved)],
    )
    .map(partKeyOf);
  const done = new Set(doneParts({ product, parts }));
  const notDone = parts
    .filter((part) => !done.has(part))
    .map((part) => ({ part, reason: notDoneReasonOf(stalePartsOf({ product, only: part })[0]) }));

  return { parts, notDone };
};

export const UNCOMPARED_RULE = 'IMPLEMENTATION-UNCOMPARED';

/**
 * One problem per file in `changed` that a part's app component reaches and that moved since the part's implemented
 * record, or that the component of a part without an implemented record reaches, so an app edit cannot land without a
 * fresh compare. A part in the implementation baseline passes
 * while each such file still has its pinned hash; an entry added to the baseline, or whose part is no longer
 * uncompared, is a problem too; with `onlyChanged`, only while the baseline file is in `changed`. Prints each baseline
 * entry.
 */
export const uncomparedAppProblemsOf = (options: {
  product: ResolvedProduct;
  changed: string[];
  invocation: string;
  onlyChanged?: boolean;
}): Problem[] => {
  const { product, invocation } = options;
  const changed = new Set(options.changed);
  const root = repoRootOf(product);
  const baselineFile = implementationBaselineFileOf(product.dir);
  const baseline = readImplementationBaseline(product.dir);
  const baselineProblem = (message: string): Problem => ({ rule: UNCOMPARED_RULE, file: baselineFile, message });

  Object.entries(baseline).forEach(([part, entry]) => console.log(baselineLineOf(part, entry)));

  const own = product.parts.filter((resolved) => resolved.origin !== 'base');
  const recordOf = (resolved: ResolvedPart) => {
    const part = partKeyOf(resolved);

    return { part, record: readImplemented(partOwnerOf({ product, part: resolved }).dir)[part] };
  };
  const appOf = (resolved: ResolvedPart) => {
    const component = linkedComponentOf(resolved.source);

    return component === null ? {} : appFilesOf({ root, component });
  };
  const driftOf = (resolved: ResolvedPart) => {
    const { part, record } = recordOf(resolved);
    const drifted = record
      ? changedAppFilesOf({ product, part, record })
      : resolved.layer === 'foundations'
        ? []
        : Object.keys(appOf(resolved)).sort((a, b) => a.localeCompare(b));

    return { part, record, drifted };
  };
  const pinOf = (resolved: ResolvedPart, drifted: string[]) => driftPinOf(drifted, appOf(resolved));

  const checksBaseline = !options.onlyChanged || changed.has(relative(root, baselineFile).split(sep).join('/'));
  const added = (checksBaseline ? addedBaselineEntriesOf({ file: baselineFile, root }) : []).map((part) =>
    baselineProblem(`${part} was added to the baseline - it may only shrink`),
  );
  const removable = Object.entries(checksBaseline ? baseline : {})
    .filter(([part]) => {
      const resolved = own.find((candidate) => partKeyOf(candidate) === part);

      return !resolved || driftOf(resolved).drifted.length === 0;
    })
    .map(([part, entry]) =>
      baselineProblem(`${part} is no longer uncompared - remove its entry (finding ${entry.finding})`),
    );

  const uncompared = own.flatMap((resolved) => {
    const { record } = recordOf(resolved);

    if (record && (!record.app || !Object.keys(record.app).some((file) => changed.has(file)))) return [];

    const { part, drifted } = driftOf(resolved);
    const entry = baseline[part];
    const pin = entry ? pinOf(resolved, drifted) : {};

    return drifted
      .filter((file) => changed.has(file) && (!entry || entry.app[file] !== pin[file]))
      .map((file) => ({
        rule: UNCOMPARED_RULE,
        file: resolve(root, file),
        part,
        message: `${
          entry
            ? `changed since ${part} was baselined for finding ${entry.finding}`
            : record
              ? `changed since ${part} was recorded as implemented (${record.at})`
              : `${part} implements it and has no implemented record`
        } - ${
          record
            ? `run ${invocation} compare --affected --product ${product.name} to compare and record every affected part`
            : `run ${invocation} check --part ${part} --product ${product.name}, then ${invocation} task ${part} --product ${product.name} --verify to compare and record it; an open point the check names blocks the record`
        }`,
      }));
  });

  return [...added, ...removable, ...uncompared];
};

const rewrite = (file: string, entries: Record<string, unknown>) => {
  const sorted = Object.entries(entries).sort(([a], [b]) => a.localeCompare(b));

  writeStampFile(file, Object.fromEntries(sorted));
};

const newerThanOf = ({ root, paths, at }: { root: string; paths: string[]; at: string }) => {
  const since = Date.parse(at);

  if (Number.isNaN(since) || paths.length === 0) return paths.length > 0;

  try {
    const git = (args: string[]) => gitText(['-C', root, ...args], { stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    const dirty = git(['--no-optional-locks', 'status', '--porcelain', '--', ...paths]);

    if (dirty) return true;

    return paths.some((path) => {
      const committed = git(['log', '-1', '--format=%ct', '--', path]);

      return committed === '' || Number(committed) * 1000 > since;
    });
  } catch {
    return true;
  }
};

const upgradeOf = (product: ResolvedProduct, resolved: ResolvedPart) => {
  const part = partKeyOf(resolved);
  const { dir } = partOwnerOf({ product, part: resolved });
  const ready = readReady(dir);
  const legacyImplemented = readLegacyImplemented(dir)[part];
  const legacy = (record: HashRecord | undefined) => !!record && !record.files;

  if (!legacy(ready[part]) && !legacyImplemented) return [];

  const now = designHashOf({ product, part: resolved });
  const root = repoRootOf(product);
  const folder = `${relative(root, dirname(resolved.file)).split(sep).join('/')}/`;
  const outside = Object.keys(now.files).filter((path) => !path.startsWith(folder));
  const holds = (record: (HashRecord & { at: string }) | undefined): record is HashRecord & { at: string } =>
    record !== undefined &&
    legacy(record) &&
    legacyHolds(record.hash, now) &&
    !newerThanOf({ root, paths: outside, at: record.at });
  const upgraded: string[] = [];
  const readyEntry = ready[part];

  if (holds(readyEntry)) {
    withProductLock(dir, () =>
      rewrite(resolve(dir, READY_FILE), {
        ...readReadyEntries(dir),
        [part]: { ...readyEntry, hash: now.hash, files: now.files },
      }),
    );
    upgraded.push('ready');
  }

  if (legacyImplemented) {
    const component = linkedComponentOf(resolved.source);
    const backfilled =
      component !== null && (designHolds(legacyImplemented.hash, now) || holds(legacyImplemented))
        ? {
            [part]: {
              ...legacyImplemented,
              hash: now.hash,
              files: now.files,
              app: legacyImplemented.app ?? appFilesOf({ root, component }),
            },
          }
        : {};

    const otherLegacy = Object.entries(readLegacyImplemented(dir)).filter(([key]) => key !== part);

    rewrite(resolve(dir, IMPLEMENTED_FILE), {
      ...Object.fromEntries(otherLegacy),
      ...readImplemented(dir),
      ...backfilled,
    });
    upgraded.push(part in backfilled ? 'implemented' : 'dropped');
  }

  return upgraded.length > 0 ? [{ part, marks: upgraded }] : [];
};

/**
 * Moves each check record and implemented record stored before file lists to the design hash, with the hash of each
 * file it covers, while its folder-only hash still holds; an implemented record also gets its app file hashes. A
 * check record whose folder changed since, or a file it reaches outside its folder that was committed or edited after
 * the record's time, stays as it is and reads as stale; such an implemented record is dropped.
 */
export const upgradeLegacyMarksOf = (options: { product: ResolvedProduct; only?: string }) =>
  partsOf(options.product, options.only).flatMap((part) => upgradeOf(options.product, part));
