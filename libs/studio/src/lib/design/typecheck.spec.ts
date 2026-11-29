import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  diagnosticsOf,
  isInstalledDiagnostic,
  keptOutputOf,
  processFailureOf,
  typecheck,
  typecheckAsync,
  withoutBaseOwn,
} from './typecheck';

const silentFailure = vi.hoisted(() => ({ active: false }));

vi.mock('child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('child_process')>();

  return {
    ...actual,
    spawnSync: (...args: Parameters<typeof actual.spawnSync>) => {
      if (!silentFailure.active) return actual.spawnSync(...args);

      return {
        error: Object.assign(new Error('spawnSync npx EPERM'), { code: 'EPERM' }),
        status: null,
        signal: null,
        stdout: '',
        stderr: '',
      };
    },
  };
});

describe('typecheck', { timeout: 60_000 }, () => {
  const dirs: string[] = [];
  const previousTsc = process.env['TSC'];

  const checkout = () => {
    const dir = mkdtempSync(join(tmpdir(), 'design-typecheck-'));

    dirs.push(dir);

    return dir;
  };

  afterEach(() => {
    dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));

    silentFailure.active = false;

    if (previousTsc === undefined) delete process.env['TSC'];
    else process.env['TSC'] = previousTsc;
  });

  it('reports compiler diagnostics as a failure', () => {
    const target = checkout();

    writeFileSync(join(target, 'broken.ts'), 'export const value: number = "text";\n');
    writeFileSync(
      join(target, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { strict: true, noEmit: true }, files: ['broken.ts'] }),
    );

    const result = typecheck({ target, tsconfig: 'tsconfig.json' });

    expect(result.kind).toBe('failed');
    expect(result.kind === 'failed' && result.output).toContain('TS2322');
  });

  it('runs without blocking, keeps incremental state in buildInfo, and finds the error again on the next run', async () => {
    const target = checkout();
    const buildInfo = join(target, 'state', 'check.tsbuildinfo');

    writeFileSync(join(target, 'broken.ts'), 'export const value: number = "text";\n');
    writeFileSync(
      join(target, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { strict: true, noEmit: true }, files: ['broken.ts'] }),
    );

    const first = await typecheckAsync({ target, tsconfig: 'tsconfig.json', buildInfo });
    const again = await typecheckAsync({ target, tsconfig: 'tsconfig.json', buildInfo });

    expect(first.kind === 'failed' && first.output).toContain('TS2322');
    expect(again.kind === 'failed' && again.output).toContain('TS2322');
    expect(existsSync(buildInfo)).toBe(true);

    writeFileSync(join(target, 'broken.ts'), 'export const value: number = 1;\n');

    expect(await typecheckAsync({ target, tsconfig: 'tsconfig.json', buildInfo })).toEqual({ kind: 'ok' });
  });

  it('prints a diagnostic as plain file(line,col) text even when colour is forced', () => {
    const target = checkout();
    const previousForce = process.env['FORCE_COLOR'];

    writeFileSync(join(target, 'broken.ts'), 'export const value: number = "text";\n');
    writeFileSync(
      join(target, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { strict: true, noEmit: true }, files: ['broken.ts'] }),
    );
    process.env['FORCE_COLOR'] = '1';

    try {
      const result = typecheck({ target, tsconfig: 'tsconfig.json' });

      expect(result.kind === 'failed' && result.output).toMatch(/^broken\.ts\(1,14\): error TS2322/m);
    } finally {
      if (previousForce === undefined) delete process.env['FORCE_COLOR'];
      else process.env['FORCE_COLOR'] = previousForce;
    }
  });

  it('passes when keep drops every diagnostic, and fails on the ones it keeps', () => {
    const target = checkout();
    const installed = join(target, 'node_modules/@ethlete/components/design/sdk/components/accordion');

    mkdirSync(installed, { recursive: true });
    writeFileSync(join(installed, 'accordion.ts'), 'export const value: number = "text";\n');
    writeFileSync(join(target, 'probe.ts'), 'export const value: number = 1;\n');
    writeFileSync(
      join(target, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: { strict: true, noEmit: true },
        files: ['probe.ts', 'node_modules/@ethlete/components/design/sdk/components/accordion/accordion.ts'],
      }),
    );

    const keep = (diagnostics: string[]) => diagnostics.filter((diagnostic) => !isInstalledDiagnostic(diagnostic));

    expect(typecheck({ target, tsconfig: 'tsconfig.json', keep })).toEqual({ kind: 'ok', skipped: 1 });

    writeFileSync(join(target, 'probe.ts'), 'export const value: number = "text";\n');

    const result = typecheck({ target, tsconfig: 'tsconfig.json', keep });

    expect(result.kind === 'failed' && result.output).toBe(
      "probe.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'.",
    );
  });

  it('reports a checker that printed nothing as not run, with the process error', () => {
    const target = checkout();

    process.env['TSC'] = '@typescript/native-preview';
    silentFailure.active = true;

    expect(typecheck({ target, tsconfig: 'tsconfig.json' })).toEqual({
      kind: 'unavailable',
      message:
        'TYPE CHECKER DID NOT RUN - npx -y @typescript/native-preview --noEmit --pretty false -p tsconfig.json printed nothing (EPERM - spawnSync npx EPERM).',
    });
  });
});

describe('processFailureOf', () => {
  it('names the signal of a killed process', () => {
    expect(processFailureOf({ signal: 'SIGKILL', status: null, message: 'Command failed: tsc' })).toBe(
      'signal SIGKILL - Command failed: tsc',
    );
  });

  it('names the exit code and the spawn error', () => {
    expect(processFailureOf({ status: 2, message: 'Command failed' })).toBe('exit code 2 - Command failed');
    expect(processFailureOf({ code: 'EPERM', message: 'spawnSync node EPERM' })).toBe('EPERM - spawnSync node EPERM');
  });

  it('never returns an empty text', () => {
    expect(processFailureOf({})).toBe('no output');
  });
});

describe('the type errors a product keeps over its installed base', () => {
  const fixture = (name: string) => readFileSync(join(__dirname, '__fixtures__', name), 'utf8');
  const keptOf = (run: string) =>
    keptOutputOf(withoutBaseOwn(diagnosticsOf(fixture(run)), diagnosticsOf(fixture('tomflix-base-tsc-b1023.txt'))));

  it('keeps none for a new part whose installed base is from another release', () => {
    expect(keptOf('tomflix-new-part-tsc-b1023.txt')).toBe('');
  });

  it('names every error of a stale sketch with its own detail lines and none of the base', () => {
    const kept = keptOf('tomflix-stale-sketch-tsc-b1023.txt');
    const heads = kept.split('\n').filter((line) => / error TS\d+:/u.test(line));

    expect(heads).toHaveLength(8);
    expect(heads.every((line) => line.startsWith('.ethlete/design/tomflix/sketches/foundations-colors/a/'))).toBe(true);
    expect(kept).toContain("'contrast' does not exist in type");
    expect(kept.split("    Type 'unknown' is not assignable to type 'Props'.")).toHaveLength(4);
    expect(kept).not.toContain('node_modules');
  });

  it('drops an installed error whose message prints a union in another order than the run of the base', () => {
    const kept = keptOf('tomflix-stale-sketch-live-b1023.txt');

    expect(kept.split('\n').filter((line) => / error TS\d+:/u.test(line))).toHaveLength(8);
    expect(kept).not.toContain('node_modules');
  });
});
