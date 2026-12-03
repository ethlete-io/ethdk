import { spawn, spawnSync } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, relative, resolve, sep } from 'path';
import { writeCacheEntry } from '../../cache-entry';
import { reachedFilesOfAll } from '../app-files';
import { FileHashes, fileHashesOf, hashOfFiles, sha16 } from '../design-hash';
import { matchesPattern } from '../harness-config';
import { Problem } from '../problem';
import { printOf } from '../tracked-reads';
import { textsOf } from '../ts-source';
import { WarmVitest } from './warm-vitest';
import { startWarmVitestInScope } from './warm-vitest-process';
import { inJobScope } from '../own-scope';

export const APP_SPEC_RULE = 'APP-SPEC';

/** A spec file vitest ran and its failed tests, each with the first line of its error, or why the file failed as a whole. */
export type SpecFailure = { file: string; failed: string[] };

/** Runs the specs related to `files` with the vitest config `config`, or answers why they did not run. */
export type RunRelatedSpecs = (options: {
  root: string;
  config: string;
  files: string[];
  shared?: string[];
}) => Promise<SpecFailure[] | string>;

type VitestJson = {
  testResults?: {
    name: string;
    status: string;
    message?: string;
    assertionResults?: { fullName: string; status: string; failureMessages?: string[] }[];
  }[];
};

const toRepoPath = (root: string, file: string) => relative(root, resolve(root, file)).split(sep).join('/');

/** The failed spec files of a vitest `--reporter=json` report, with repo paths. */
export const specFailuresOf = (options: { root: string; report: string }): SpecFailure[] => {
  const parsed = JSON.parse(options.report) as VitestJson;

  return (parsed.testResults ?? [])
    .filter((result) => result.status === 'failed')
    .map((result) => {
      const failed = (result.assertionResults ?? [])
        .filter((assertion) => assertion.status === 'failed')
        .map((assertion) => {
          const reason = assertion.failureMessages?.[0]?.split('\n')[0]?.trim();

          return reason ? `${assertion.fullName} (${reason})` : assertion.fullName;
        });

      return {
        file: toRepoPath(options.root, result.name),
        failed: failed.length > 0 ? failed : [result.message?.split('\n')[0] || 'the file failed to run'],
      };
    });
};

const vitestOf = (root: string) => {
  const local = join(root, 'node_modules', '.bin', 'vitest');

  return existsSync(local) ? { command: local, args: [] } : { command: 'npx', args: ['vitest'] };
};

export const specRunArgsOf = (options: { root: string; config: string; report: string; specs: string[] }) => [
  'run',
  '--passWithNoTests',
  '--pool=forks',
  '--config',
  options.config,
  '--reporter=json',
  `--outputFile=${options.report}`,
  ...options.specs.map((spec) => resolve(options.root, spec)),
];

type SpecReach = { files: FileHashes; related?: string[] };
/** What a spec reached when it was last read, and whether it passed on exactly those files. */
type SpecEntry = SpecReach & { passed: boolean };

/** The specs of a vitest config as of `env`, which also covers the shared-file scope. */
export type SpecLedger = { env: string; specs: Record<string, SpecEntry> };

const ledgerDirOf = (root: string) => join(root, 'node_modules', '.cache', 'ethlete-design', 'app-specs');
const ledgerNameOf = (root: string, config: string) => `${sha16(resolve(root, config))}.json`;

const readLedger = (root: string, config: string): SpecLedger | null => {
  try {
    const parsed = JSON.parse(readFileSync(join(ledgerDirOf(root), ledgerNameOf(root, config)), 'utf8')) as SpecLedger;

    return typeof parsed?.env === 'string' && parsed.specs && typeof parsed.specs === 'object' ? parsed : null;
    // eslint-disable-next-line ethlete/no-silent-catch-error -- a missing or broken ledger runs every related spec
  } catch {
    return null;
  }
};

const ENV_FILES = ['tsconfig.base.json', 'yarn.lock', 'package-lock.json', 'pnpm-lock.yaml'];

/** The hash of a vitest config, the files its strings name (setup files, tsconfig), and the lockfile. */
export const specEnvOf = (root: string, config: string) => {
  const file = resolve(root, config);
  const named = textsOf(existsSync(file) ? readFileSync(file, 'utf8') : '')
    .map((text) => resolve(dirname(file), text))
    .filter((path) => existsSync(path) && statSync(path).isFile());

  return hashOfFiles(fileHashesOf(root, [file, ...named, ...ENV_FILES.map((name) => join(root, name))]));
};

const SPEC_FILE = /\.spec\.[cm]?tsx?$/u;

const specFilesOf = (root: string, config: string): string[] | null => {
  const listed = spawnSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '--', toRepoPath(root, dirname(resolve(root, config)))],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );

  if (listed.status !== 0) return null;

  return listed.stdout
    .split('\n')
    .filter((file) => SPEC_FILE.test(file) && existsSync(resolve(root, file)))
    .sort();
};

const heldHashes = new Map<string, { print: string; hash: string | undefined }>();

/** The hash of a repo file, read again only once its stat changes; `undefined` for a file that cannot be read. */
const heldHashOf = (root: string, path: string) => {
  const file = resolve(root, path);
  const print = printOf({ kind: 'stat', path: file });
  const known = heldHashes.get(file);

  if (known?.print === print) return known.hash;

  const hash = print === 'missing' ? undefined : fileHashesOf(root, [file])[toRepoPath(root, file)];

  heldHashes.set(file, { print, hash });

  return hash;
};

/**
 * The specs of `config` to run for `files` and the ledger to keep after the run: a spec runs when it reaches one of
 * the files (or is one, or lies in one of them as a folder) and did not pass on the files it reaches today. `reachOf`
 * gets every spec the ledger holds no fresh entry for, in one call; `changed` tells whether the ledger differs.
 */
export const specsToRunOf = (options: {
  root: string;
  config: string;
  files: string[];
  specs: string[];
  ledger: SpecLedger | null;
  shared?: string[];
  reachOf: (specs: string[]) => Map<string, SpecReach>;
}) => {
  const { root, config, ledger } = options;
  const env = sha16(JSON.stringify([specEnvOf(root, config), options.shared ?? []]));
  const known = ledger?.env === env ? ledger.specs : {};
  const isFresh = (entry: SpecEntry | undefined): entry is SpecEntry =>
    !!entry && Object.entries(entry.files).every(([path, hash]) => heldHashOf(root, path) === hash);
  const stale = options.specs.filter((spec) => !isFresh(known[spec]));
  const reached = stale.length > 0 ? options.reachOf(stale) : new Map<string, SpecReach>();
  const seeds = options.files.map((file) => toRepoPath(root, file));
  const specs: Record<string, SpecEntry> = {};
  const run: string[] = [];

  for (const spec of options.specs) {
    const fresh = reached.get(spec);
    const next = fresh ? { ...fresh, passed: false } : (known[spec] as SpecEntry);
    const relatedFiles = next.related && new Set(next.related);
    const related = seeds.some(
      (seed) =>
        seed === spec || spec.startsWith(`${seed}/`) || (relatedFiles ? relatedFiles.has(seed) : seed in next.files),
    );

    specs[spec] = next;

    if (related && !next.passed) run.push(spec);
  }

  const changed = ledger?.env !== env || stale.length > 0 || Object.keys(ledger.specs).length !== options.specs.length;

  return { run, ledger: { env, specs }, changed };
};

/** The hashes of the files each spec reaches, walked together and hashed once per file stat. */
const reachOfSpecs = (options: { root: string; specs: string[]; shared: string[] }) => {
  const { root, specs, shared } = options;
  const related = shared.length
    ? reachedFilesOfAll({
        root,
        components: specs,
        stopAt: (file) => shared.some((pattern) => matchesPattern(toRepoPath(root, file), pattern)),
      })
    : undefined;

  return new Map(
    [...reachedFilesOfAll({ root, components: specs })].map(([spec, files]) => {
      const hashes: FileHashes = {};

      for (const file of files.map((path) => toRepoPath(root, path)).sort()) {
        const hash = heldHashOf(root, file);

        if (hash !== undefined) hashes[file] = hash;
      }

      const reachable = related?.get(spec);

      return [
        spec,
        {
          files: hashes,
          ...(reachable && reachable.length < files.length
            ? { related: reachable.map((file) => toRepoPath(root, file)) }
            : {}),
        },
      ] as const;
    }),
  );
};

const spawnSpecFiles = (options: {
  root: string;
  config: string;
  specs: string[];
}): Promise<SpecFailure[] | string> => {
  const { root, config, specs } = options;

  const dir = mkdtempSync(join(tmpdir(), 'et-design-app-spec-'));
  const report = join(dir, 'report.json');
  const { command, args } = vitestOf(root);

  return new Promise((done) => {
    const scoped = inJobScope('spec', {
      command: {
        command,
        args: [...args, ...specRunArgsOf({ root, config, report, specs })],
        env: process.env,
      },
    });
    const child = spawn(scoped.command, scoped.args, {
      cwd: root,
      env: scoped.env,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let errors = '';

    child.stderr.on('data', (chunk: Buffer) => (errors = `${errors}${chunk.toString()}`.slice(-2000)));
    child.on('error', (error) => done(`vitest did not start: ${error.message}`));
    child.on('close', (code) => {
      try {
        done(
          existsSync(report)
            ? specFailuresOf({ root, report: readFileSync(report, 'utf8') })
            : `vitest exited with ${code} and wrote no report: ${errors.trim().split('\n').slice(-3).join(' ')}`,
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });
};

type StartWarmVitest = (options: { root: string; config: string }) => Promise<WarmVitest>;

let warmStart: StartWarmVitest | null = null;
const warmVitests = new Map<string, { env: string; vitest: Promise<WarmVitest> }>();

/**
 * Keeps one vitest per config up across `runRelatedSpecs` calls of this process, for a long-lived process such as the
 * resident; a changed vitest environment (`specEnvOf`) or an exited vitest starts a new one. Resolves the function that
 * closes them. Without it, each run spawns a vitest of its own.
 */
export const keepSpecRunsWarm = (start: StartWarmVitest = startWarmVitestInScope) => {
  warmStart = start;

  return async () => {
    warmStart = null;

    const closing = [...warmVitests.values()].map(({ vitest }) => vitest.then((warm) => warm.close()));

    warmVitests.clear();
    await Promise.allSettled(closing);
  };
};

const warmVitestOf = (options: { root: string; config: string; env: string }) => {
  const { root, config, env } = options;
  const slot = `${resolve(root)}\0${resolve(root, config)}`;
  const held = warmVitests.get(slot);

  if (held?.env === env) return held.vitest;
  if (held) void held.vitest.then((warm) => warm.close()).catch(() => undefined);
  if (!warmStart) return null;

  const vitest = warmStart({ root, config });

  warmVitests.set(slot, { env, vitest });
  const drop = () => warmVitests.get(slot)?.vitest === vitest && warmVitests.delete(slot);

  vitest.then((warm) => warm.exited?.then(drop), drop);

  return vitest;
};

const runSpecFiles = async (options: {
  root: string;
  config: string;
  env: string;
  specs: string[];
  watched: string[];
}): Promise<SpecFailure[] | string> => {
  const { root, specs, watched } = options;

  if (specs.length === 0) return [];

  const warm = await warmVitestOf(options)?.catch(() => null);

  if (!warm) return spawnSpecFiles(options);

  const failures = await warm.run(specs, watched);

  return typeof failures === 'string'
    ? failures
    : failures.map(({ file, failed }) => ({ file: toRepoPath(root, file), failed }));
};

const heldLedgers = new Map<string, SpecLedger>();

/**
 * Runs the specs of `config` related to `files` that did not pass on the files they reach today. The ledger of which
 * specs passed on which files stays in memory for the next check and in `node_modules/.cache` for the next process.
 */
export const runRelatedSpecs: RunRelatedSpecs = ({ root, config, files, shared = [] }) => {
  const specs = specFilesOf(root, config);

  if (specs === null) return Promise.resolve('the specs of the vitest config could not be listed with git');

  const slot = `${resolve(root)}\0${resolve(root, config)}`;
  const { run, ledger, changed } = specsToRunOf({
    root,
    config,
    files,
    specs,
    shared,
    ledger: heldLedgers.get(slot) ?? readLedger(root, config),
    reachOf: (stale) => reachOfSpecs({ root, specs: stale, shared }),
  });

  heldLedgers.set(slot, ledger);

  const watched = [...new Set(run.flatMap((spec) => Object.keys(ledger.specs[spec]?.files ?? {})))];

  return runSpecFiles({ root, config, env: ledger.env, specs: run, watched }).then((failures) => {
    if (typeof failures !== 'string') {
      for (const spec of run) {
        const entry = ledger.specs[spec];

        if (entry) entry.passed = !failures.some(({ file }) => file === spec);
      }

      if (changed || run.length > 0)
        writeCacheEntry(ledgerDirOf(root), { name: ledgerNameOf(root, config), text: JSON.stringify(ledger) });
    }

    return failures;
  });
};

/**
 * The linked components and the files they reach inside the harness app. A shared dependency stands for its own spec.
 */
export const specSeedsOf = (options: {
  root: string;
  app: string;
  components: string[];
  files: string[];
  shared: string[];
}): string[] => {
  const seeds = new Set<string>();
  const app = toRepoPath(options.root, options.app);
  const components = new Set(options.components.map((file) => toRepoPath(options.root, file)));

  for (const file of options.files) {
    if (components.has(file)) {
      seeds.add(file);
      continue;
    }

    if (app && !file.startsWith(`${app}/`)) continue;

    if (!options.shared.some((pattern) => matchesPattern(file, pattern))) {
      seeds.add(file);
      continue;
    }

    const own = file.replace(/\.[cm]?tsx?$/u, '.spec.ts');

    if (own !== file && existsSync(resolve(options.root, own))) seeds.add(own);
  }

  return [...seeds];
};

const subjectsOf = (spec: string) => {
  const stem = spec.replace(/\.spec\.[cm]?tsx?$/u, '');

  return ['.ts', '.html', '.css'].map((extension) => `${stem}${extension}`);
};

/**
 * One `APP-SPEC` problem per failed spec, on the innermost checked part whose app files hold the file the spec tests
 * (the part reaching the fewest files), else on `(product)`.
 */
export const appSpecProblemsOf = (options: {
  parts: { part: string; files: string[] }[];
  failures: SpecFailure[];
}): Map<string, Problem[]> => {
  const problems = new Map<string, Problem[]>();

  for (const failure of options.failures) {
    const subjects = subjectsOf(failure.file);
    const owner =
      options.parts
        .filter(({ files }) => files.includes(failure.file) || subjects.some((subject) => files.includes(subject)))
        .sort((a, b) => a.files.length - b.files.length)[0]?.part ?? '(product)';
    const list = problems.get(owner) ?? [];

    list.push({ rule: APP_SPEC_RULE, file: failure.file, message: `fails: ${failure.failed.join('; ')}` });
    problems.set(owner, list);
  }

  return problems;
};
