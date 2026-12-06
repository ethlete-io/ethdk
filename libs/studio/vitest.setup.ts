import { basename, join } from 'path';
import { RENDER_WORKER_ENV, SOURCE_WORKERS, SOURCE_WORKERS_ENV } from './vitest.global-setup';

const bundled = new Set<string>(SOURCE_WORKERS.map((name) => `${name}.js`));

// A worker thread cannot load the TypeScript source of the render worker, and loads the others through jiti for
// seconds; the global setup bundles them once per run.
vi.mock('./src/lib/design/package-root', async (importOriginal) => {
  const original = await importOriginal<typeof import('./src/lib/design/package-root')>();
  const worker = process.env[RENDER_WORKER_ENV];
  const sourceWorkers = process.env[SOURCE_WORKERS_ENV];

  if (!worker || !sourceWorkers)
    throw new Error(
      `${RENDER_WORKER_ENV} or ${SOURCE_WORKERS_ENV} is not set: run the design specs through a config with ./vitest.global-setup.ts`,
    );

  const packageFileOf = (file: string) => {
    if (file.endsWith('render-worker.js')) return worker;

    return bundled.has(basename(file)) ? join(sourceWorkers, basename(file)) : original.packageFileOf(file);
  };

  return { ...original, packageFileOf };
});

// No spec may start the `claude -p` reviewer or shoot for it; a spec that injects its own command runs the real gate.
vi.mock('./src/lib/design/sketch-review', async (importOriginal) => {
  const original = await importOriginal<typeof import('./src/lib/design/sketch-review')>();

  return {
    ...original,
    sketchReviewOf: (options: Parameters<typeof original.sketchReviewOf>[0]) =>
      options.command ? original.sketchReviewOf(options) : Promise.resolve(null),
  };
});
