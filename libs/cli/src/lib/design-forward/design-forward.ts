import { spawn } from 'child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'fs';
import { posix, win32 } from 'path';

/** Overrides which Studio design entry the CLI runs. */
export const STUDIO_DESIGN_ENV = 'ETHLETE_STUDIO_DESIGN';

/** The `productName` in apps/ethlete-studio/src-tauri/tauri.conf.json, which names Tauri's install folders. */
const PRODUCT_NAME = 'Ethlete Studio';

/** Where the Tauri config bundles the design runtime under the resource folder, and its entry. */
const RUNTIME_ENTRY = ['cli-runtime', 'src', 'bin.js'];

const STUDIO_IDENTIFIER = 'io.ethlete.studio';
const RUNTIME_RECORD = 'design-runtime.json';

type StudioLocation = { platform: NodeJS.Platform; env: NodeJS.ProcessEnv; home: string };

/**
 * The design entries an installed Studio can carry on `platform`, in the order they are tried: the
 * resource folders Tauri gives a deb or rpm on Linux, an app bundle on macOS and an NSIS install on Windows.
 */
export const studioDesignEntries = (options: StudioLocation) => {
  const { platform, env, home } = options;
  const named = env[STUDIO_DESIGN_ENV];

  if (named) return [named];

  if (platform === 'win32') {
    return [env['LOCALAPPDATA'], env['ProgramFiles']]
      .filter((dir): dir is string => !!dir)
      .map((dir) => win32.join(dir, PRODUCT_NAME, ...RUNTIME_ENTRY));
  }

  if (platform === 'darwin') {
    const resources = posix.join(`${PRODUCT_NAME}.app`, 'Contents', 'Resources', ...RUNTIME_ENTRY);

    return [posix.join('/Applications', resources), posix.join(home, 'Applications', resources)];
  }

  return [posix.join('/usr/lib', PRODUCT_NAME, ...RUNTIME_ENTRY)];
};

const studioRuntimeRecord = ({ platform, env, home }: StudioLocation) => {
  if (platform === 'win32') {
    const appData = env['APPDATA'];

    return appData && win32.isAbsolute(appData) ? win32.join(appData, STUDIO_IDENTIFIER, RUNTIME_RECORD) : undefined;
  }

  const xdgData = env['XDG_DATA_HOME'];
  const data =
    platform === 'darwin'
      ? posix.join(home, 'Library', 'Application Support')
      : xdgData && posix.isAbsolute(xdgData)
        ? xdgData
        : posix.join(home, '.local', 'share');

  return posix.join(data, STUDIO_IDENTIFIER, RUNTIME_RECORD);
};

const readStudioRuntime = (record: string, platform: NodeJS.Platform) => {
  try {
    const data: unknown = JSON.parse(readFileSync(record, 'utf8'));

    if (typeof data !== 'object' || data === null || !('entry' in data) || typeof data.entry !== 'string') return;

    const paths = platform === 'win32' ? win32 : posix;

    return paths.isAbsolute(data.entry) ? data.entry : undefined;
  } catch {
    return;
  }
};

const isRuntimeFile = (entry: string) => {
  try {
    return statSync(entry).isFile();
  } catch {
    return false;
  }
};

const sameFile = (a: string, b: string) => {
  try {
    return realpathSync(a) === realpathSync(b);
  } catch {
    return false;
  }
};

export type DesignRoute = { kind: 'forward'; entry: string } | { kind: 'missing'; message: string };

/**
 * Which design tool `et design` forwards to: the one `ETHLETE_STUDIO_DESIGN` names, else the installed Studio's.
 * `self` is the forwarder's own file: an entry that resolves to it is skipped, so a record or override that names
 * a forwarder cannot make it start itself again and again.
 */
export const designRouteOf = (
  options: StudioLocation & { exists?: (path: string) => boolean; self?: string },
): DesignRoute => {
  const { platform, env, exists = existsSync, self } = options;
  const named = env[STUDIO_DESIGN_ENV];
  const isSelf = (path: string) => !!self && sameFile(path, self);

  const record = named ? undefined : studioRuntimeRecord(options);
  const recordedEntry = record && readStudioRuntime(record, platform);

  if (recordedEntry && isRuntimeFile(recordedEntry) && !isSelf(recordedEntry)) {
    return { kind: 'forward', entry: recordedEntry };
  }

  const entries = studioDesignEntries(options);
  const entry = entries.find((path) => exists(path) && !isSelf(path));

  if (entry) return { kind: 'forward', entry };

  return {
    kind: 'missing',
    message: [
      '`et design` runs the design tool of Ethlete Studio, and no installed Studio was found. Looked for:',
      ...(record ? [`  ${record} (Studio runtime record)`] : []),
      ...(recordedEntry ? [`  ${recordedEntry} (recorded runtime)`] : []),
      ...entries.map((path) => `  ${path}`),
      '',
      'Install Studio from https://github.com/ethlete-io/ethdk/releases, or point',
      `${STUDIO_DESIGN_ENV} at the cli-runtime/src/bin.js of a Studio installed elsewhere.`,
    ].join('\n'),
  };
};

/** Runs `node <entry> design …` with this process's stdio, so an MCP client speaks to the Studio tool directly. */
export const forwardDesign = (options: { entry: string; argv: string[]; root: string }): Promise<number> =>
  new Promise((done, fail) => {
    const child = spawn(process.execPath, [options.entry, 'design', ...options.argv], {
      cwd: options.root,
      stdio: 'inherit',
    });

    const relay = (signal: NodeJS.Signals) => child.kill(signal);

    process.on('SIGINT', relay).on('SIGTERM', relay);
    child.once('error', fail);
    child.once('exit', (code, signal) => {
      process.off('SIGINT', relay).off('SIGTERM', relay);
      done(code ?? (signal ? 1 : 0));
    });
  });
