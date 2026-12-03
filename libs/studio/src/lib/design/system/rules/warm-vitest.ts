import { readFileSync, realpathSync, statSync } from 'fs';
import { isAbsolute, relative, resolve, sep } from 'path';
import { Writable } from 'stream';
import { pathToFileURL } from 'url';

type ModuleNode = { file: string | null };
type HotContext = {
  file: string;
  timestamp: number;
  modules: ModuleNode[];
  read: () => string;
  server: unknown;
};
type VitePlugin = { name: string; handleHotUpdate?: unknown };
type ViteServer = {
  config: { plugins: readonly VitePlugin[] };
  environments: Record<string, { moduleGraph: { idToModuleMap: Map<string, ModuleNode> } }>;
  moduleGraph: { getModulesByFile: (file: string) => Set<ModuleNode> | undefined };
  watcher: { emit: (event: string, file: string) => boolean };
};
type TestError = { message?: string };
type TestCase = { fullName: string; result: () => { state: string; errors?: readonly TestError[] } };
type TestModule = {
  moduleId: string;
  state: () => string;
  errors: () => TestError[];
  children: { allTests: () => Iterable<TestCase> };
};
type Vitest = {
  projects: { vite: ViteServer }[];
  standalone: () => Promise<void>;
  globTestSpecifications: (filters: string[]) => Promise<unknown[]>;
  runTestSpecifications: (specs: unknown[]) => Promise<{ testModules: TestModule[]; unhandledErrors: unknown[] }>;
  invalidateFile: (file: string) => void;
  close: () => Promise<void>;
};
type CreateVitest = (
  ...args: [
    options: Record<string, unknown>,
    viteOverrides?: Record<string, unknown>,
    vitestOptions?: { stdout?: Writable; stderr?: Writable },
  ]
) => Promise<Vitest>;

/** A spec file and its failed tests with short error summaries, or why the file failed as a whole. */
export type WarmSpecFailure = { file: string; failed: string[] };

/** A vitest of one config that stays up between runs, so a run pays no start and no transform of unchanged files. */
export type WarmVitest = {
  run: (specs: string[], watched?: string[]) => Promise<WarmSpecFailure[] | string>;
  close: () => Promise<void>;
  exited?: Promise<void>;
};

const quiet = () => new Writable({ write: (...args: [unknown, unknown, () => void]) => args[2]() });

const errorSummary = (text: string | undefined) =>
  text
    ?.trim()
    .split('\n', 3)
    .map((line) => line.trim())
    .join(' ') ?? '';

const rebasePath = (from: string, to: string) => (file: string) => {
  const absolute = resolve(from, file);

  if (from === to) return absolute;

  const local = relative(from, absolute);

  return local === '..' || local.startsWith(`..${sep}`) || isAbsolute(local) ? absolute : resolve(to, local);
};

let configLoadQueue = Promise.resolve();

const createVitestInTestEnv = (create: () => Promise<Vitest>) => {
  // Concurrent config loads would restore process.env while another config still needs the test environment.
  const loading = configLoadQueue.then(async () => {
    const env = { TEST: 'true', VITEST: 'true', NODE_ENV: process.env['NODE_ENV'] ?? 'test' };
    const previous = Object.keys(env).map((key) => [key, process.env[key]] as const);

    Object.assign(process.env, env);

    try {
      return await create();
    } finally {
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  configLoadQueue = loading.then(
    () => undefined,
    () => undefined,
  );

  return loading;
};

/** `createVitest` of the vitest the checkout installs, or of the one next to this package. */
export const loadCreateVitest = async (root: string): Promise<CreateVitest> => {
  const path = require.resolve('vitest/node', { paths: [root, __dirname] });
  const loaded = (await import(pathToFileURL(path).href)) as { createVitest: CreateVitest };

  return loaded.createVitest;
};

/** The files the module graphs of `vitest` hold, outside `node_modules`. */
const graphFilesOf = (vitest: Vitest) => {
  const files = new Set<string>();

  for (const { vite } of vitest.projects)
    for (const environment of Object.values(vite.environments))
      for (const { file } of environment.moduleGraph.idToModuleMap.values())
        if (file && !file.includes('/node_modules/')) files.add(file);

  return files;
};

const stampOf = (file: string) => {
  const stat = statSync(file, { bigint: true, throwIfNoEntry: false });

  if (!stat) return { print: 'missing', changedAt: -1 };

  const changedNs = stat.mtimeNs > stat.ctimeNs ? stat.mtimeNs : stat.ctimeNs;

  return {
    print: `${stat.mtimeNs}:${stat.ctimeNs}:${stat.size}:${stat.ino}`,
    changedAt: Number(changedNs / BigInt(1_000_000)),
  };
};

/**
 * Tells the vite servers of `vitest` about a changed file as a vite dev server does on a file change: its modules
 * drop their transform and the plugins' `handleHotUpdate` hooks see it (vitest turns hmr off, so vite calls none).
 */
const announceChange = async (vitest: Vitest, file: string) => {
  vitest.invalidateFile(file);

  for (const { vite } of vitest.projects) {
    vite.watcher.emit('change', file);

    for (const plugin of vite.config.plugins) {
      if (typeof plugin.handleHotUpdate !== 'function') continue;

      const hook = plugin.handleHotUpdate as (context: HotContext) => unknown;
      const affected = await hook.call(plugin, {
        file,
        timestamp: Date.now(),
        modules: [...(vite.moduleGraph.getModulesByFile(file) ?? [])],
        read: () => readFileSync(file, 'utf8'),
        server: vite,
      });

      if (Array.isArray(affected))
        for (const module of affected as ModuleNode[]) if (module.file) vitest.invalidateFile(module.file);
    }
  }
};

const failuresOf = (modules: TestModule[], unhandled: unknown[]): WarmSpecFailure[] | string => {
  if (unhandled.length > 0) return `vitest reported an unhandled error: ${errorSummary(String(unhandled[0]))}`;

  return modules
    .filter((module) => module.state() === 'failed')
    .map((module) => {
      const failed = [...module.children.allTests()]
        .filter((test) => test.result().state === 'failed')
        .map((test) => {
          const reason = errorSummary(test.result().errors?.[0]?.message);

          return reason ? `${test.fullName} (${reason})` : test.fullName;
        });

      return {
        file: module.moduleId,
        failed: failed.length > 0 ? failed : [errorSummary(module.errors()[0]?.message) || 'the file failed to run'],
      };
    });
};

/**
 * Starts a vitest of `config` that runs specs on request until closed. Before each run, a file of the module graphs
 * or of `watched` that changed since the last run drops its transform; files inlined by a plugin (an Angular
 * `templateUrl`) reach the plugin through `handleHotUpdate`. Runs of one warm vitest wait for each other.
 */
export const startWarmVitest = async (options: {
  root: string;
  config: string;
  createVitest?: CreateVitest;
}): Promise<WarmVitest> => {
  const root = realpathSync(options.root);
  const toVitestPath = rebasePath(options.root, root);
  const toCallerPath = rebasePath(root, options.root);
  const createVitest = options.createVitest ?? (await loadCreateVitest(root));
  const vitest = await createVitestInTestEnv(() =>
    createVitest(
      { config: toVitestPath(options.config), watch: false, passWithNoTests: true, pool: 'threads', reporters: [] },
      {},
      { stdout: quiet(), stderr: quiet() },
    ),
  );

  await vitest.standalone();

  const seen = new Map<string, string>();
  let queue: Promise<unknown> = Promise.resolve();

  const runNow = async (specs: string[], watched: string[]) => {
    const files = new Set([...graphFilesOf(vitest), ...watched.map(toVitestPath)]);

    for (const file of files) {
      const { print } = stampOf(file);
      const before = seen.get(file);

      if (before !== undefined && before !== print) await announceChange(vitest, file);

      seen.set(file, print);
    }

    const startedAt = Date.now();
    const chosen = await vitest.globTestSpecifications(specs.map(toVitestPath));
    const result = await vitest.runTestSpecifications(chosen);

    for (const file of graphFilesOf(vitest)) {
      const { print, changedAt } = stampOf(file);

      // A file first read by this run and changed while it ran may have been read before the change.
      if (!seen.has(file)) seen.set(file, changedAt < startedAt ? print : 'read during a change');
    }

    const failures = failuresOf(result.testModules, result.unhandledErrors);

    return typeof failures === 'string'
      ? failures
      : failures.map(({ file, failed }) => ({ file: toCallerPath(file), failed }));
  };

  return {
    run: (specs, watched = []) => {
      const next = queue.then(() => runNow(specs, watched));

      queue = next.catch(() => undefined);

      return next.catch((error: unknown) => `the warm vitest failed: ${errorSummary(String(error))}`);
    },
    close: () => vitest.close(),
  };
};
