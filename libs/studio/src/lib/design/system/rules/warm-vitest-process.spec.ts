import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import { keepSpecRunsWarm, runRelatedSpecs } from './app-spec';
import { startWarmVitestInScope } from './warm-vitest-process';

const projectOf = () => {
  const root = mkdtempSync(join(tmpdir(), 'warm-vitest-process-'));
  const seen = join(root, 'seen.txt');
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
  write(
    'app/src/sum.spec.ts',
    `import { readFileSync, writeFileSync } from 'fs';
import { isMainThread } from 'node:worker_threads';
import { sum } from './sum';

it('adds', () => {
  const hostPid = isMainThread ? process.ppid : process.pid;
  writeFileSync(${JSON.stringify(seen)}, hostPid + '\\n' + readFileSync('/proc/self/cgroup', 'utf8'));
  expect(sum(1, 2)).toBe(3);
});
`,
  );
  spawnSync('git', ['init', '-q'], { cwd: root });

  const check = (body: string) => {
    write('app/src/sum.ts', `export const sum = (a: number, b: number) => ${body};\n`);

    return runRelatedSpecs({ root, config: 'app/vite.config.mts', files: [join(root, 'app/src/sum.ts')] });
  };
  const host = () => Number(readFileSync(seen, 'utf8').split('\n')[0]);

  return { root, seen, check, host, remove: () => rmSync(root, { recursive: true, force: true }) };
};

describe('keepSpecRunsWarm', () => {
  const { check, host, remove } = projectOf();
  const close = keepSpecRunsWarm();

  afterAll(async () => {
    await close();
    remove();
  });

  it('runs the specs in one resident vitest process of its own and replaces it when it dies', async () => {
    expect(await check('a + b')).toEqual([]);

    const first = host();

    expect(first).not.toBe(process.pid);
    expect(await check('b + a')).toEqual([]);
    expect(host()).toBe(first);

    process.kill(first, 'SIGKILL');
    await new Promise((done) => setTimeout(done, 500));

    expect(await check('a + b + 0')).toEqual([]);
    expect(host()).not.toBe(first);
  }, 120_000);
});

const userSystemd =
  process.platform === 'linux' &&
  spawnSync('systemd-run', ['--user', '--scope', '--quiet', '--collect', 'true'], { timeout: 10_000 }).status === 0;

describe.skipIf(!userSystemd)('startWarmVitestInScope on the real kernel', () => {
  it('runs the vitest workers of a design server in a spec scope, outside the server scope', async () => {
    const { root, seen, remove } = projectOf();
    const warm = await startWarmVitestInScope({ root, config: 'app/vite.config.mts', unit: 'design-server-1.scope' });

    try {
      expect(await warm.run(['app/src/sum.spec.ts'])).toEqual([]);
      expect(readFileSync(seen, 'utf8').split('\n')[1]).toMatch(
        new RegExp(`/design-spec-${process.pid}-\\d+-\\d+\\.scope$`),
      );
    } finally {
      await warm.close();
      remove();
    }
  }, 120_000);
});
