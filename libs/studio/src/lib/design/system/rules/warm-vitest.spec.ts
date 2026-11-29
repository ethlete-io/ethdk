import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import { keepSpecRunsWarm, runRelatedSpecs } from './app-spec';
import { startWarmVitest } from './warm-vitest';

const projectOf = () => {
  const root = mkdtempSync(join(tmpdir(), 'warm-vitest-'));
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
    utimesSync(join(root, file), new Date(), new Date(Date.now() + 1000 * Math.random()));
  };

  write(
    'app/vite.config.mts',
    "export default { root: import.meta.dirname, test: { globals: true, include: ['src/**/*.spec.ts'] } };",
  );
  write('app/src/sum.ts', 'export const sum = (a: number, b: number) => a + b;\n');
  write('app/src/sum.spec.ts', "import { sum } from './sum';\n\nit('adds', () => expect(sum(1, 2)).toBe(3));\n");
  spawnSync('git', ['init', '-q'], { cwd: root });

  return { root, write };
};

describe('keepSpecRunsWarm', () => {
  const { root, write } = projectOf();
  const started: string[] = [];
  const close = keepSpecRunsWarm((options) => {
    started.push(options.config);

    return startWarmVitest(options);
  });

  afterAll(async () => {
    await close();
    rmSync(root, { recursive: true, force: true });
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
