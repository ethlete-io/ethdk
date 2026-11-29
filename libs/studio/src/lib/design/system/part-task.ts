import { writeDesignJsonFile } from './design-file';
import { createHash } from 'crypto';
import { posix, relative, resolve } from 'path';
import { appFilesOf } from './app-files';
import { changedFilesOf, designHolds, FileHashes, isOptionalFileHashes } from './design-hash';
import { DESIGN_DIR } from '../design-config';
import { git, gitStatusOf, showFilesOf } from '../git-reader';
import { matchesPattern } from './harness-config';
import { buildReadyOf, BuildReadyInputs, checkBlockersOf } from './part-build-ready';
import { readyMarkOf, readyPartOf } from './part-ready';
import { reachableFilesOf, repoRootOf } from './reachable-files';
import { readStampText } from './stamp-files';
import { partKeyOf, ResolvedProduct } from './resolve-product';
import { partLinkOf } from './sketch/part-definition';
import { headHoldsPart } from './sketch/edit-sketch';
import { DIRECT_EDIT_PENDING } from './rules/direct-edit-pending';

export const IMPLEMENTED_FILE = 'implemented.json';

/**
 * The design hash a part was last implemented at, when, the props hash of each state it had then, and the hash of
 * each repository file its app component reached.
 */
export type PartImplemented = {
  hash: string;
  at: string;
  states: Record<string, string>;
  files: FileHashes;
  app: FileHashes;
};

/** An implemented record stored before file lists or app hashes, which reads as no record until an upgrade adds them. */
export type LegacyImplemented = Omit<PartImplemented, 'files' | 'app'> & { files?: FileHashes; app?: FileHashes };

/** A part a task can build: its design hash, the component path its `implements` names, and the directory of its records. */
export type TaskPart = { part: string; hash: string; dir: string; component: string; earlier?: string[] };

/** The states a task names: added since the implemented record, with changed props, or all when only the rest changed. */
export type TaskStates = { added: string[]; changed: string[]; all: boolean };

const implementedFileOf = (dir: string) => resolve(dir, IMPLEMENTED_FILE);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const isRecordShape = (value: unknown): value is LegacyImplemented =>
  isRecord(value) &&
  typeof value['hash'] === 'string' &&
  typeof value['at'] === 'string' &&
  isRecord(value['states']) &&
  Object.values(value['states']).every((hash) => typeof hash === 'string') &&
  isOptionalFileHashes(value['files']) &&
  isOptionalFileHashes(value['app']);

const isImplemented = (value: unknown): value is PartImplemented =>
  isRecordShape(value) && value.files !== undefined && value.app !== undefined;

const isLegacyImplemented = (value: unknown): value is LegacyImplemented =>
  isRecordShape(value) && !isImplemented(value);

const sortedKeys = (_key: string, value: unknown) =>
  isRecord(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value;

/** The hash of a state's props as JSON with sorted keys, so reordering keys is no change. */
export const stateHashOf = (props: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(props, sortedKeys) ?? 'undefined')
    .digest('hex')
    .slice(0, 16);

const implementedEntriesOf = <T>(dir: string, keep: (value: unknown) => value is T): Record<string, T> => {
  const text = readStampText(implementedFileOf(dir));

  if (text === null) return {};

  try {
    const parsed: unknown = JSON.parse(text);

    return isRecord(parsed)
      ? Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, T] => keep(entry[1])))
      : {};
  } catch {
    return {};
  }
};

export const readImplemented = (dir: string) => implementedEntriesOf(dir, isImplemented);

export const readLegacyImplemented = (dir: string) => implementedEntriesOf(dir, isLegacyImplemented);

/**
 * Records a part as implemented at its current hash with the props hash of each of its `states` and the `app` file
 * hashes, or says why not.
 */
export const markImplemented = (options: {
  product: ResolvedProduct;
  part: string;
  states: Record<string, unknown>;
  app: FileHashes;
  at?: string;
}): PartImplemented | string => {
  const found = readyPartOf({ product: options.product, part: options.part });

  if (typeof found === 'string') return found;

  const implemented: PartImplemented = {
    hash: found.hash,
    at: options.at ?? new Date().toISOString(),
    states: Object.fromEntries(
      Object.entries(options.states)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([state, props]) => [state, stateHashOf(props)]),
    ),
    files: found.design.files,
    app: options.app,
  };
  const entries = Object.entries({ ...readImplemented(found.dir), [options.part]: implemented }).sort(([a], [b]) =>
    a.localeCompare(b),
  );

  writeDesignJsonFile({ file: implementedFileOf(found.dir), value: Object.fromEntries(entries) });

  return implemented;
};

/** Whether an implemented record's design hash still matches the part a task builds. */
export const implementedHolds = (hash: string | undefined, task: Pick<TaskPart, 'hash' | 'earlier'>) =>
  hash !== undefined && (hash === task.hash || (task.earlier ?? []).includes(hash));

/** The part an `implements` link names at its current design hash, or why a task cannot build it: unknown part, no or a route-only link. */
export const linkedTaskPartOf = (options: { product: ResolvedProduct; part: string }): TaskPart | string => {
  const { product, part } = options;
  const found = readyPartOf({ product, part });

  if (typeof found === 'string') return found;

  const link = partLinkOf(found.resolved.source);

  if (link.kind === 'none') return `${part} has no implements link - a task needs the component it builds`;
  if (link.kind === 'unreadable') return `${part} has an implements link the task cannot read - make it a literal`;

  const component = link.kind === 'route' ? link.component : link.path;

  if (component === null)
    return `${part} links only its route - add the presentational component it renders for compare (Q195): implements: { route: '/…', component: '<repo path>.component.ts' }`;

  return { part, hash: found.hash, dir: found.dir, component, earlier: found.design.earlier.hashes };
};

/** The part a task builds, or why not: what `linkedTaskPartOf` refuses, or each blocker while the part is not build-ready. */
export const taskPartOf = (options: {
  product: ResolvedProduct;
  part: string;
  inputs: BuildReadyInputs;
}): TaskPart | string => {
  const linked = linkedTaskPartOf(options);

  if (typeof linked === 'string') return linked;

  const ready = buildReadyOf(options);

  return ready.ready
    ? linked
    : [
        `${options.part} is not build-ready:`,
        ...ready.blockers.map((blocker) => `  ${blocker.kind}: ${blocker.text}`),
      ].join('\n');
};

const headHoldsEdit = (product: ResolvedProduct, part: string) => {
  const resolved = product.parts.find((candidate) => partKeyOf(candidate) === part);

  return resolved !== undefined && resolved.origin !== 'base' && headHoldsPart(product, resolved);
};

const withoutCommittedEdit = (options: { product: ResolvedProduct; part: string; inputs: BuildReadyInputs }) => {
  const { product, part, inputs } = options;

  if (!headHoldsEdit(product, part)) return inputs;

  return {
    ...inputs,
    pointsOf: (key: string) =>
      inputs.pointsOf(key).filter((point) => key !== part || point.kind !== 'direct-edit' || point.sketch !== null),
    problemsOf: (key: string) =>
      inputs.problemsOf(key).filter((problem) => key !== part || problem.rule !== DIRECT_EDIT_PENDING),
  };
};

const noRecordTextOf = (options: { product: ResolvedProduct; part: string; inputs: BuildReadyInputs }) => {
  const check = `design check --product ${options.product.name} --part ${options.part}`;
  const blockers = checkBlockersOf({ ...options, inputs: withoutCommittedEdit(options) }).filter(
    (blocker) => blocker.kind !== 'pending' && blocker.kind !== 'embedded',
  );

  return blockers.length === 0
    ? `${options.part} has no check record at its current design - run ${check} first`
    : [
        `${options.part} has no check record at its current design - design check writes none while:`,
        ...blockers.map((blocker) => `  ${blocker.kind}: ${blocker.text}`),
        `resolve them, then run ${check}`,
      ].join('\n');
};

/**
 * The part `task --verify` checks, or why not: what `linkedTaskPartOf` refuses, or a check record that does not hold,
 * naming each blocker that keeps the check from writing one.
 */
export const verifiedTaskPartOf = (options: {
  product: ResolvedProduct;
  part: string;
  inputs: () => BuildReadyInputs;
}): TaskPart | string => {
  const linked = linkedTaskPartOf(options);

  if (typeof linked === 'string') return linked;

  return readyMarkOf(options) === null ? noRecordTextOf({ ...options, inputs: options.inputs() }) : linked;
};

/** The states added or changed since the implemented record; without a record every state is added. */
export const taskStatesOf = (options: {
  states: Record<string, unknown>;
  hash: string;
  earlier?: string[];
  record: PartImplemented | undefined;
}): TaskStates => {
  const { states, record } = options;
  const names = Object.keys(states);

  if (!record) return { added: names, changed: [], all: false };

  const added = names.filter((name) => record.states[name] === undefined);
  const changed = names.filter(
    (name) => record.states[name] !== undefined && record.states[name] !== stateHashOf(states[name]),
  );

  return { added, changed, all: added.length === 0 && changed.length === 0 && !implementedHolds(record.hash, options) };
};

/** The repo paths of the `libs/<lib>/design/**` files a part imports, directly or through the files it reaches. */
export const importedSdkDesignFilesOf = (options: { product: ResolvedProduct; part: string }): string[] => {
  const part = options.product.parts.find((candidate) => partKeyOf(candidate) === options.part);

  if (!part) return [];

  const root = repoRootOf(options.product);

  return [...reachableFilesOf(options.product, [part]).sdkDesign.keys()]
    .map((file) => relative(root, file).split('\\').join('/'))
    .filter((file) => /^libs\/[^/]+\/design\//u.test(file));
};

/**
 * The repo paths a task may change: the component folder, a changeset, the harness map, the app files the harness
 * shares with the design, the `libs/<lib>/design/**` files the part imports, and for `sdk` a docs guide.
 */
export const allowedFilesOf = (options: {
  product: string;
  component: string;
  harnessMap: string | null;
  shared?: string[];
  imported?: string[];
}): string[] => [
  `${posix.dirname(options.component)}/**`,
  '.changeset/*.md',
  ...(options.harnessMap === null ? [] : [options.harnessMap]),
  ...(options.shared ?? []),
  ...(options.imported ?? []),
  ...(options.product === 'sdk' ? ['apps/docs/components/**'] : []),
];

const NOT_IMPLEMENTATION_FILES = [
  'plans/**',
  'apps/ethlete-studio/docs/**',
  '.changeset/**',
  'apps/docs/components/**',
];

/** The files of a diff that never count as implementation: plans, the Studio docs, changesets and the docs guides. */
export const notImplementationFilesOf = (files: string[]) =>
  files.filter((file) => NOT_IMPLEMENTATION_FILES.some((pattern) => matchesPattern(file, pattern)));

/** The linked parts of a product, other than `except`, whose allowed files hold one of `files`, in product order. */
export const ownerPartsOf = (options: { product: ResolvedProduct; files: string[]; except: string[] }): string[] =>
  options.product.parts
    .map((candidate) => partKeyOf(candidate))
    .filter((part) => !options.except.includes(part))
    .filter((part) => {
      const linked = linkedTaskPartOf({ product: options.product, part });

      if (typeof linked === 'string') return false;

      const allowed = allowedFilesOf({
        product: options.product.name,
        component: linked.component,
        harnessMap: null,
      });

      return filesOutsideOf({ files: options.files, allowed }).length < options.files.length;
    });

/** The files of a diff outside the allowed patterns of `allowedFilesOf`. */
export const filesOutsideOf = (options: { files: string[]; allowed: string[] }) =>
  options.files.filter((file) => !options.allowed.some((pattern) => matchesPattern(file, pattern)));

/**
 * The files of a diff that import the part - a relative import of its component file, folder or a sibling in it - and
 * the spec next to each importer.
 */
export const importersOf = (options: { files: string[]; component: string; read: (file: string) => string | null }) => {
  const dir = posix.dirname(options.component);
  const importers = options.files.filter((file) => {
    const source = options.read(file);

    if (source === null || !/\.ts$/u.test(file) || file.endsWith('.spec.ts')) return false;

    return Array.from(source.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]*)['"]/gu), ([, specifier]) =>
      posix.join(posix.dirname(file), specifier ?? ''),
    ).some((target) => target === dir || target.startsWith(`${dir}/`));
  });

  return options.files.filter(
    (file) => importers.includes(file) || importers.includes(file.replace(/\.spec\.ts$/u, '.ts')),
  );
};

/** The files of a diff under the design folder, which never count as implementation. */
export const designFilesOf = (files: string[]) => files.filter((file) => file.startsWith(`${DESIGN_DIR}/`));

const relativeImportsOf = (file: string, source: string) =>
  Array.from(source.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]*)['"]/gu), ([, specifier]) =>
    posix.join(posix.dirname(file), specifier ?? ''),
  );

/**
 * The app files that wire the part in: each non-spec file under the app's `src` folder that imports the part's component
 * folder, directly or through other such files, the part's own spec, and the non-spec app files its direct importers
 * import.
 */
export const wiringFilesOf = (options: {
  files: string[];
  component: string;
  read: (file: string) => string | null;
}) => {
  const dir = posix.dirname(options.component);
  const src = `${options.component.split('/').slice(0, 3).join('/')}/`;
  const existing = new Set(options.files);
  const resolved = (target: string) =>
    [`${target}.ts`, target, `${target}/index.ts`].find((candidate) => existing.has(candidate)) ?? null;
  const candidates = options.files
    .filter((file) => file.startsWith(src) && !file.startsWith(`${dir}/`))
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
    .map((file) => {
      const source = options.read(file);

      return { file, imports: source === null ? [] : relativeImportsOf(file, source) };
    });
  const wiring = new Set([options.component.replace(/\.ts$/u, '.spec.ts')]);
  const importsWiring = (target: string) =>
    target === dir || target.startsWith(`${dir}/`) || wiring.has(resolved(target) ?? '');

  for (let grown = true; grown;) {
    grown = false;

    for (const { file, imports } of candidates) {
      if (!wiring.has(file) && imports.some(importsWiring)) {
        wiring.add(file);
        grown = true;
      }
    }
  }

  const direct = candidates.filter(({ imports }) =>
    imports.some((target) => target === dir || target.startsWith(`${dir}/`)),
  );

  for (const { imports } of direct) {
    for (const target of imports) {
      const file = resolved(target);

      if (file !== null && candidates.some((candidate) => candidate.file === file)) wiring.add(file);
    }
  }

  return options.files.filter((file) => wiring.has(file));
};

const ROUND_TRIP_COMMITS = 50;

/**
 * The commit that wrote the current content of a path, with its subject and whether it is HEAD; null when none
 * does. A commit that only restores content an earlier commit already had (a wipe and its restore, a revert) is
 * passed over for the commit that first wrote that content.
 */
export const gitLastCommitOf = (options: { root: string; paths: string[] }) => {
  const cwd = options.root;
  const pathspec = options.paths.map((path) => `:(glob)${path}`);
  const commits = git(['log', `-${ROUND_TRIP_COMMITS}`, '--format=%H %P', '--', ...pathspec], {
    cwd,
    stdio: 'pipe',
  })
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [sha = '', parent] = line.split(' ');

      return { sha, parent };
    });
  const same = (a: string, b: string) =>
    gitStatusOf(['diff', '--quiet', a, b, '--', ...pathspec], { cwd, stdio: 'pipe' }).status === 0;
  const head = commits[0];

  if (!head) return null;

  let index = 0;

  for (let later = 1; later < commits.length; later++) {
    const parent = commits[later]?.parent;

    if (parent && same(head.sha, parent)) index = later + 1;
  }

  const writer =
    commits[index]?.sha ??
    git(['log', '-1', '--format=%H', commits[index - 1]?.parent ?? head.sha, '--', ...pathspec], {
      cwd,
      stdio: 'pipe',
    }).trim();
  const sha = writer === '' ? head.sha : writer;
  const subject = git(['log', '-1', '--format=%s', sha], { cwd, stdio: 'pipe' }).trim();

  return { sha, subject, isHead: git(['rev-parse', 'HEAD'], { cwd, stdio: 'pipe' }).trim() === sha };
};

/** The files git tracks under a folder at a revision. */
export const gitTreeFilesOf = (options: { root: string; rev: string; dir: string }) =>
  git(['ls-tree', '-r', '--name-only', options.rev, '--', options.dir], { cwd: options.root, stdio: 'pipe' })
    .split('\n')
    .filter((line) => line !== '');

/**
 * Reads files at the end of a git range: `prime` reads every file it names in one git process, and `read` answers a
 * file's content, or null when it is gone, reading an unprimed file on its own.
 */
export const gitFilesAtOf = (options: { root: string; range: string }) => {
  const rev = options.range.includes('..') ? (options.range.split('..').pop() ?? options.range) : options.range;
  const contents = new Map<string, string | null>();
  const prime = (files: string[]) => {
    const unread = files.filter((file) => !contents.has(file));

    if (unread.length === 0) return;

    try {
      for (const [file, blob] of showFilesOf({ cwd: options.root, rev, paths: unread })) {
        contents.set(file, blob?.toString('utf8') ?? null);
      }
    } catch {
      unread.forEach((file) => contents.set(file, null));
    }
  };

  return {
    prime,
    read: (file: string) => {
      prime([file]);

      return contents.get(file) ?? null;
    },
  };
};

/** The `git diff` patch of one file in a range, with the whole file as context. */
export const gitDiffPatchOf = (options: { root: string; range: string; file: string }) =>
  git(['diff', '--unified=1000000', options.range, '--', options.file], { cwd: options.root, stdio: 'pipe' });

/** The `git diff` patch of a whole range, without context lines. */
export const gitRangePatchOf = (options: { root: string; range: string }) =>
  git(['diff', '--unified=0', '--no-renames', '--no-color', options.range], { cwd: options.root, stdio: 'pipe' });

const IDENTIFIER = /^-{0,2}[A-Za-z_$][\w$-]*$/u;

const tokensOf = (line: string) => line.match(/-{0,2}[A-Za-z_$][\w$-]*|\d[\w.]*|\s+|[^\s\w$]/gu) ?? [];

const isIdentifierSwap = (removed: string, added: string) => {
  const before = tokensOf(removed);
  const after = tokensOf(added);

  return (
    before.length === after.length &&
    before.every((token, index) => {
      const other = after[index] ?? '';

      return token === other || (IDENTIFIER.test(token) && IDENTIFIER.test(other));
    })
  );
};

/**
 * The files of a `git diff --unified=0` patch with a change that is not an identifier swap. A swap removes lines and adds
 * as many, each added line equal to its removed line after replacing identifier tokens; an added, deleted or binary
 * file is never one.
 */
export const nonIdentifierSwapFilesOf = (patch: string) => {
  const failed = new Set<string>();
  let file = '';
  let inHeader = false;
  let removed: string[] = [];
  let added: string[] = [];
  const flush = () => {
    if (removed.length !== added.length || removed.some((line, index) => !isIdentifierSwap(line, added[index] ?? ''))) {
      failed.add(file);
    }

    removed = [];
    added = [];
  };

  for (const line of patch.split('\n')) {
    const header = /^diff --git a\/(.*) b\//u.exec(line);

    if (header) {
      flush();
      file = header[1] ?? '';
      inHeader = true;
    } else if (inHeader) {
      if (/^(?:new file|deleted file|Binary files|GIT binary patch)/u.test(line)) failed.add(file);
      if (line.startsWith('@@')) inHeader = false;
    } else if (line.startsWith('\\')) {
      continue;
    } else if (line.startsWith('-')) {
      if (added.length > 0) flush();
      removed.push(line.slice(1));
    } else if (line.startsWith('+')) {
      added.push(line.slice(1));
    } else {
      flush();
    }
  }

  flush();
  failed.delete('');

  return [...failed];
};

/** The git range `--verify` checks: a range as given, a single commit `x` as `x^..x`. */
export const verifyRangeOf = (rev: string) => (rev.includes('..') ? rev : `${rev}^..${rev}`);

/** Each file `git diff --name-status --no-renames` names for a range, from the repository root, with its status. */
export const gitDiffChangesOf = (options: { root: string; range: string }) =>
  git(['diff', '--name-status', '--no-renames', options.range], { cwd: options.root, stdio: 'pipe' })
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [status = '', file = ''] = line.split('\t');

      return { status: status === 'A' || status === 'D' ? status : 'M', file } as {
        status: 'A' | 'M' | 'D';
        file: string;
      };
    });

/** The files `git diff` names for a range, from the repository root. */
export const gitDiffFilesOf = (options: { root: string; range: string }) =>
  gitDiffChangesOf(options).map(({ file }) => file);

const SURFACE_DIRECTIVES = [['data-et-auto-surface', 'etAutoSurface']] as const;

/**
 * Each theming attribute a part's source uses, mapped to the `@ethlete/core` API the implementation puts there: the
 * surface directives, and per semantic colour type `[etProvideColor]` bound to `injectSemanticColorTheme(<type>)`.
 */
export const themingDirectivesOf = (source: string) => [
  ...SURFACE_DIRECTIVES.filter(([attribute]) => new RegExp(`${attribute}(?![\\w-])`, 'u').test(source)).map(
    ([attribute, directive]) => `${attribute} -> ${directive}`,
  ),
  ...[...new Set(Array.from(source.matchAll(/data-et-semantic-color=["']?([\w-]+)/gu), ([, type]) => type))].map(
    (type) => `data-et-semantic-color="${type}" -> [etProvideColor] bound to injectSemanticColorTheme('${type}')`,
  ),
];

/** The component an `implements` link names for compare, or `null` for none, an unreadable or a route-only link. */
export const linkedComponentOf = (source: string) => {
  const link = partLinkOf(source);

  return link.kind === 'component' ? link.path : link.kind === 'route' ? link.component : null;
};

/** The repository files of a part's app component that changed since its implemented record. */
export const changedAppFilesOf = (options: { product: ResolvedProduct; part: string; record: PartImplemented }) => {
  const { product, part, record } = options;
  const component = linkedComponentOf(product.parts.find((candidate) => partKeyOf(candidate) === part)?.source ?? '');

  if (component === null) return [];

  return changedFilesOf(record.app, appFilesOf({ root: repoRootOf(product), component }));
};

/**
 * The product's own implemented parts whose app files changed since their implemented record, each with those files:
 * the parts a change left uncompared.
 */
export const affectedPartsOf = (product: ResolvedProduct): { part: string; files: string[] }[] => {
  const implemented = readImplemented(product.dir);

  return product.parts
    .filter((resolved) => resolved.origin !== 'base' && resolved.layer !== 'foundations')
    .flatMap((resolved) => {
      const part = partKeyOf(resolved);
      const record = implemented[part];
      const files = record ? changedAppFilesOf({ product, part, record }) : [];

      return files.length > 0 ? [{ part, files }] : [];
    });
};

/**
 * The parts of a product whose implemented record is at the hash of their holding check record, and whose app files did
 * not change since.
 */
export const doneParts = (options: { product: ResolvedProduct; parts: string[] }) =>
  options.parts.filter((part) => {
    const found = readyPartOf({ product: options.product, part });
    const mark = readyMarkOf({ product: options.product, part });

    if (typeof found === 'string' || mark === null) return false;

    const record = readImplemented(found.dir)[part];

    return (
      !!record &&
      (record.hash === mark.hash || designHolds(record.hash, found.design)) &&
      changedAppFilesOf({ product: options.product, part, record }).length === 0
    );
  });
