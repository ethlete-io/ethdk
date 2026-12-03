import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { keepSpecRunsWarm, runRelatedSpecs } from './app-spec';
import { startWarmVitest } from './warm-vitest';

const projectOf = () => {
  const dir = mkdtempSync(join(tmpdir(), 'warm-vitest-'));
  const checkout = join(dir, 'checkout');
  const root = join(dir, 'linked');
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
    utimesSync(join(root, file), new Date(), new Date(Date.now() + 1000 * Math.random()));
  };

  mkdirSync(checkout);
  symlinkSync(checkout, root, 'junction');
  write(
    'app/vite.config.mts',
    "export default { root: import.meta.dirname, test: { globals: true, include: ['src/**/*.spec.ts'] } };",
  );
  write('app/src/sum.ts', 'export const sum = (a: number, b: number) => a + b;\n');
  write('app/src/sum.spec.ts', "import { sum } from './sum';\n\nit('adds', () => expect(sum(1, 2)).toBe(3));\n");
  spawnSync('git', ['init', '-q'], { cwd: root });

  return { root, write, remove: () => rmSync(dir, { recursive: true, force: true }) };
};

it('runs resident app specs in worker threads', async () => {
  const { root, write, remove } = projectOf();
  const config = 'app/vite.config.mts';
  const spec = 'app/src/worker.spec.ts';

  write(
    spec,
    "import { isMainThread } from 'node:worker_threads';\nit('uses a worker thread', () => expect(isMainThread).toBe(false));",
  );

  try {
    const warm = await startWarmVitest({ root, config });

    try {
      expect(await warm.run([spec])).toEqual([]);
    } finally {
      await warm.close();
    }
  } finally {
    remove();
  }
}, 60_000);

it('loads the config with the CLI test environment and restores the resident environment', async () => {
  const { root, write, remove } = projectOf();
  const config = 'app/vite.config.mts';
  const spec = 'app/src/sum.spec.ts';

  write(
    config,
    `export default {
      root: import.meta.dirname,
      define: { __CONFIG_ENV__: JSON.stringify([process.env.TEST, process.env.VITEST, process.env.NODE_ENV]) },
      test: { globals: true },
    };`,
  );
  write(spec, "it('sees the CLI test environment', () => expect(__CONFIG_ENV__).toEqual(['true', 'true', 'test']));");

  vi.stubEnv('TEST', 'resident');
  vi.stubEnv('VITEST', undefined);
  vi.stubEnv('NODE_ENV', undefined);

  try {
    const warm = await startWarmVitest({ root, config });

    try {
      expect(await warm.run([spec])).toEqual([]);
      expect([process.env['TEST'], process.env['VITEST'], process.env['NODE_ENV']]).toEqual([
        'resident',
        undefined,
        undefined,
      ]);
    } finally {
      await warm.close();
    }
  } finally {
    vi.unstubAllEnvs();
    remove();
  }
}, 60_000);

it('includes a bounded number of lines from a test error', async () => {
  const { root, write, remove } = projectOf();
  const spec = 'app/src/sum.spec.ts';

  write(
    spec,
    `it('uses SDK controls', () => {
      throw new Error('the test logged SDK errors:\\n  First SDK error\\n  Second SDK error\\n  Third SDK error');
    });`,
  );

  try {
    const warm = await startWarmVitest({ root, config: 'app/vite.config.mts' });

    try {
      expect(await warm.run([spec])).toEqual([
        {
          file: join(root, spec),
          failed: ['uses SDK controls (the test logged SDK errors: First SDK error Second SDK error)'],
        },
      ]);
    } finally {
      await warm.close();
    }
  } finally {
    remove();
  }
}, 60_000);

describe('keepSpecRunsWarm', () => {
  const { root, write, remove } = projectOf();
  const started: string[] = [];
  const close = keepSpecRunsWarm((options) => {
    started.push(options.config);

    return startWarmVitest(options);
  });

  afterAll(async () => {
    await close();
    remove();
  });

  const check = () => runRelatedSpecs({ root, config: 'app/vite.config.mts', files: [join(root, 'app/src/sum.ts')] });

  it('runs the specs of later checks in the vitest the first one started, on the files as they are now', async () => {
    expect(await check()).toEqual([]);

    write('app/src/sum.ts', 'export const sum = (a: number, b: number) => a - b;\n');

    expect(await check()).toEqual([{ file: 'app/src/sum.spec.ts', failed: [expect.stringContaining('adds')] }]);

    write('app/src/sum.ts', 'export const sum = (a: number, b: number) => b + a;\n');

    expect(await check()).toEqual([]);
    expect(started).toEqual(['app/vite.config.mts']);
  }, 60_000);

  it('sees a rewrite that keeps the mtime of the file', async () => {
    const file = join(root, 'app/src/sum.ts');
    const { atime, mtime } = statSync(file);

    writeFileSync(file, 'export const sum = (a: number, b: number) => a * b;\n');
    utimesSync(file, atime, mtime);

    expect(await check()).toEqual([{ file: 'app/src/sum.spec.ts', failed: [expect.stringContaining('adds')] }]);
  }, 60_000);
});
