import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { templateCheckOf } from './sketch-typecheck.mts';

type TemplateCheck = ReturnType<typeof templateCheckOf>;

/**
 * Starts Angular's template check of `files` on a worker thread, so the caller's event loop stays free meanwhile.
 * The returned promise holds the same result as `templateCheckOf(files)`.
 */
export const startTemplateCheckOf = (files: string[]): Promise<TemplateCheck> =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { templateCheckFiles: files } });

    worker.once('message', (entries: [[string, string[]][], [string, string[]][]]) =>
      resolve({ errors: new Map(entries[0]), unusedImports: new Map(entries[1]) }),
    );
    worker.once('error', reject);
  });

const files = (workerData as { templateCheckFiles?: string[] } | null)?.templateCheckFiles;

if (!isMainThread && parentPort && files) {
  const { errors, unusedImports } = templateCheckOf(files);

  parentPort.postMessage([[...errors], [...unusedImports]]);
}
