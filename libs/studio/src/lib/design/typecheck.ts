import { readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { execPlain, spawnPlainAsync } from '@ethlete/cli-core/plain-output';

/**
 * A tool the checker shells out to, taken from the checkout first and from this package second, so
 * a checkout that keeps design calls need not install anything of its own. The path comes out of
 * the package's own `bin` field, because an `exports` map hides the file from a direct resolve.
 */
export const binaryOf = (options: { target: string; pkg: string; bin: string }) => {
  const { target, pkg, bin } = options;

  try {
    const manifest = require.resolve(`${pkg}/package.json`, { paths: [target, __dirname] });
    const declared = (JSON.parse(readFileSync(manifest, 'utf8')) as { bin?: string | Record<string, string> }).bin;
    const path = typeof declared === 'string' ? declared : declared?.[bin];

    return path ? resolve(dirname(manifest), path) : null;
  } catch {
    return null;
  }
};

/** A bundler stack runs to hundreds of frames and says nothing. Keep the message. */
export const trim = (text: string) =>
  [...new Set(text.split('\n').filter((line) => !/^\s+at /.test(line) && line.trim() !== ''))].slice(0, 12).join('\n');

const printedOf = (error: unknown) => {
  const shape = error as { stdout?: string; stderr?: string };

  return `${shape.stdout ?? ''}${shape.stderr ?? ''}`;
};

export const outputOf = (error: unknown) => trim(printedOf(error));

/** Why a child process failed when it printed nothing: its error, exit code or signal. */
export const processFailureOf = (error: unknown) => {
  const shape = error as { message?: string; code?: string; status?: number | null; signal?: string | null };
  const exit = shape.signal
    ? `signal ${shape.signal}`
    : typeof shape.status === 'number'
      ? `exit code ${shape.status}`
      : shape.code;

  return [exit, shape.message ? trim(shape.message) : null].filter(Boolean).join(' - ') || 'no output';
};

export type TypecheckResult =
  | { kind: 'ok'; skipped?: number }
  | { kind: 'unavailable'; message: string }
  | { kind: 'failed'; output: string; skipped?: number };

type TscCommand = { file: string; args: string[] };

type TypecheckOptions = {
  target: string;
  tsconfig: string;
  /** Where `tsc --incremental` keeps its state between runs; without it every run checks from scratch. */
  buildInfo?: string;
};

const tscCommandOf = (options: TypecheckOptions): TscCommand | TypecheckResult => {
  const { target, tsconfig, buildInfo } = options;
  /**
   * `TSC=@typescript/native-preview` runs the Go port, which is about a third faster - but it
   * rejects a `baseUrl` in the config, so a repository that still uses one cannot run it.
   */
  const native = process.env['TSC'];
  const tsc = native ? null : binaryOf({ target, pkg: 'typescript', bin: 'tsc' });

  if (!native && !tsc)
    return {
      kind: 'unavailable',
      message: 'NO TYPE CHECKER - neither the checkout nor this package resolves typescript.',
    };

  const incremental = buildInfo ? ['--incremental', '--tsBuildInfoFile', buildInfo] : [];

  return native
    ? { file: 'npx', args: ['-y', native, '--noEmit', '--pretty', 'false', '-p', tsconfig] }
    : {
        file: process.execPath,
        args: [tsc as string, '--noEmit', '--pretty', 'false', ...incremental, '-p', tsconfig],
      };
};

const DIAGNOSTIC_HEAD = /^(.+?)\(\d+,\d+\): error TS\d+:/u;
const INSTALLED_FILE = /(^|[\\/])node_modules[\\/]/u;

/** The diagnostics of a tsc run, each with the indented lines that detail it. */
export const diagnosticsOf = (printed: string) => {
  const blocks: string[][] = [];

  for (const line of printed.split('\n')) {
    const last = blocks[blocks.length - 1];

    if (/^\s/u.test(line) && !DIAGNOSTIC_HEAD.test(line) && last) last.push(line);
    else if (line.trim() !== '') blocks.push([line]);
  }

  return blocks.map((block) => block.join('\n'));
};

/** Whether a diagnostic of `diagnosticsOf` lies in a file inside a `node_modules`. */
export const isInstalledDiagnostic = (diagnostic: string) =>
  INSTALLED_FILE.test(DIAGNOSTIC_HEAD.exec(diagnostic)?.[1] ?? '');

const placeOf = (diagnostic: string) => DIAGNOSTIC_HEAD.exec(diagnostic)?.[0] ?? diagnostic;

/**
 * `diagnostics` without the errors in installed files that `baseOwn`, the run of the base on its own, also shows at the
 * same place with the same code. The message text does not count: tsc prints a union in another order per program.
 */
export const withoutBaseOwn = (diagnostics: string[], baseOwn: string[]) => {
  const basePlaces = new Set(baseOwn.map(placeOf));

  return diagnostics.filter((diagnostic) => !isInstalledDiagnostic(diagnostic) || !basePlaces.has(placeOf(diagnostic)));
};

const SHOWN_DIAGNOSTICS = 20;

/** The text of the diagnostics a run keeps, each with its own detail lines. */
export const keptOutputOf = (kept: string[]) =>
  [
    ...kept.slice(0, SHOWN_DIAGNOSTICS).map(trim),
    ...(kept.length > SHOWN_DIAGNOSTICS ? [`${kept.length - SHOWN_DIAGNOSTICS} more type errors`] : []),
  ].join('\n');

type Keep<T> = (diagnostics: string[]) => T;

const failureOf = (
  command: TscCommand,
  run: { error: unknown; kept: string[] | null; total?: number },
): TypecheckResult => {
  const { error, kept } = run;
  const output = kept ? keptOutputOf(kept) : outputOf(error);
  const skipped = kept && run.total ? run.total - kept.length : 0;
  const skippedField = skipped > 0 ? { skipped } : {};

  if (output) return { kind: 'failed', output, ...skippedField };
  if (kept) return { kind: 'ok', ...skippedField };

  return {
    kind: 'unavailable',
    message: `TYPE CHECKER DID NOT RUN - ${[command.file, ...command.args].join(' ')} printed nothing (${processFailureOf(error)}).`,
  };
};

/** Runs `tsc --noEmit --pretty false -p <tsconfig>` from the checkout; it fails on the diagnostics `keep` keeps. */
export const typecheck = (options: TypecheckOptions & { keep?: Keep<string[]> }): TypecheckResult => {
  const command = tscCommandOf(options);

  if ('kind' in command) return command;

  try {
    execPlain([command.file, ...command.args], { cwd: options.target });
  } catch (error) {
    const printed = printedOf(error);
    const diagnostics = diagnosticsOf(printed);

    return failureOf(command, {
      error,
      kept: options.keep && printed.trim() ? options.keep(diagnostics) : null,
      total: diagnostics.length,
    });
  }

  return { kind: 'ok' };
};

/** `typecheck` in a child process that does not block the event loop. */
export const typecheckAsync = async (
  options: TypecheckOptions & { keep?: Keep<string[] | Promise<string[]>> },
): Promise<TypecheckResult> => {
  const command = tscCommandOf(options);

  if ('kind' in command) return command;

  const result = await spawnPlainAsync([command.file, ...command.args], { cwd: options.target });

  if (result.error || result.status !== 0) {
    const printed = printedOf(result);
    const diagnostics = diagnosticsOf(printed);
    const kept = options.keep && printed.trim() ? await options.keep(diagnostics) : null;

    return failureOf(command, {
      error: {
        ...result,
        message: result.error?.message,
        code: (result.error as NodeJS.ErrnoException | undefined)?.code,
      },
      kept,
      total: diagnostics.length,
    });
  }

  return { kind: 'ok' };
};
