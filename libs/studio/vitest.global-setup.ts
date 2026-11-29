import { Plugin } from 'esbuild';
import { existsSync, readdirSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';

export const RENDER_WORKER_ENV = 'ETHLETE_SPEC_RENDER_WORKER';
export const SOURCE_WORKERS_ENV = 'ETHLETE_SPEC_SOURCE_WORKERS';
export const SOURCE_WORKERS = ['merge-worker', 'pixel-pair-worker', 'sketch-check-worker'] as const;

const buildRenderWorker = async (root: string) => {
  const { buildSync } = await import('esbuild');
  const outfile = join(root, 'render-worker', 'render-worker.js');

  buildSync({
    entryPoints: [join(__dirname, 'src/lib/design/render-worker.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['@angular/*'],
    outfile,
    logLevel: 'error',
  });

  return outfile;
};

/** Packages stay external, and every bundled file keeps the `__dirname` and `__filename` it has in the source tree. */
const sourcePaths: Plugin = {
  name: 'source-paths',
  setup: (build) => {
    build.onResolve({ filter: /^[^./]/ }, ({ path }) =>
      path.startsWith('@ethlete/') ? undefined : { external: true },
    );
    build.onLoad({ filter: /\.ts$/ }, ({ path }) => {
      const text = readFileSync(path, 'utf8');

      if (!/__dirname|__filename/.test(text)) return undefined;

      return {
        contents: `var __dirname = ${JSON.stringify(dirname(path))}, __filename = ${JSON.stringify(path)};\n${text}`,
        loader: 'ts',
      };
    });
  },
};

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/**
 * The source workers would load through jiti in every thread they start, seconds per start. Their bundle requires its
 * packages at run time, so it must lie inside the checkout, where Node finds `node_modules`.
 */
const buildSourceWorkers = async () => {
  const { build } = await import('esbuild');
  const parent = resolve(__dirname, '../../node_modules/.cache/studio-spec-workers');
  const outdir = join(parent, String(process.pid));

  for (const name of existsSync(parent) ? readdirSync(parent) : [])
    if (!isAlive(Number(name))) rmSync(join(parent, name), { recursive: true, force: true });

  await build({
    entryPoints: Object.fromEntries(
      SOURCE_WORKERS.map((name) => [name, join(__dirname, 'src/lib/design/system/sketch', `${name}.ts`)]),
    ),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outdir,
    tsconfig: join(__dirname, 'tsconfig.lib.json'),
    plugins: [sourcePaths],
    logLevel: 'error',
  });

  return outdir;
};

// Must run after ../cli/vitest.global-setup.ts, which points TMPDIR at the run's own folder and removes it at teardown.
export default async function setup() {
  process.env[RENDER_WORKER_ENV] = await buildRenderWorker(tmpdir());

  const sourceWorkers = await buildSourceWorkers();

  process.env[SOURCE_WORKERS_ENV] = sourceWorkers;

  return () => {
    delete process.env[RENDER_WORKER_ENV];
    delete process.env[SOURCE_WORKERS_ENV];
    rmSync(sourceWorkers, { recursive: true, force: true });
  };
}
