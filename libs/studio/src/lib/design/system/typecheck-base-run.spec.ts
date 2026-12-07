import { spawn } from 'child_process';
import { cpSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { readConfig } from '../design-config';
import { resolveProduct } from './resolve-product';
import { typecheckProductAsync } from './system-tsconfig';

const base = vi.hoisted(() => ({ pid: 0 }));

vi.mock('@ethlete/cli-core/plain-output', async (original) => {
  const actual = await original<typeof import('@ethlete/cli-core/plain-output')>();

  return {
    ...actual,
    spawnPlainAsync: async (argv: readonly string[]) => {
      const buildInfo = argv[argv.indexOf('--tsBuildInfoFile') + 1] ?? '';

      if (!buildInfo.endsWith('.base.tsconfig.json.tsbuildinfo')) return { status: 0, stdout: '', stderr: '' };

      const writer = spawn(
        process.execPath,
        [
          '-e',
          `const fs = require('fs'); const dir = ${JSON.stringify(dirname(buildInfo))}; const end = Date.now() + 1500;
           for (let n = 0; Date.now() < end; n++) try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(dir + '/state-' + n, 'x'); } catch {}`,
        ],
        { stdio: 'ignore' },
      );

      base.pid = writer.pid ?? 0;

      return new Promise((done) => writer.on('close', (status) => done({ status, stdout: '', stderr: '' })));
    },
  };
});

const isRunning = (pid: number) => {
  try {
    process.kill(pid, 0);

    return true;
  } catch {
    return false;
  }
};

describe('typecheckProductAsync', () => {
  it('settles only after the typecheck of the base has exited, so no tsc writes into the checkout after it', async () => {
    const target = mkdtempSync(join(tmpdir(), 'cli-design-typecheck-base-run-'));

    cpSync(join(__dirname, '__fixtures__'), target, { recursive: true });

    const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });

    expect(await typecheckProductAsync({ target, product })).toEqual({ kind: 'ok' });
    expect(base.pid).toBeGreaterThan(0);
    expect(isRunning(base.pid)).toBe(false);
  });
});
