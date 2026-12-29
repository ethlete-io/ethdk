import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AtRule, parse, type ChildNode, type Container, type Document, type Root, type Rule } from 'postcss';
import { isHeadOpen } from './electron/component-class.mjs';
import { isClassBehind } from './electron/data-loops.mjs';
import {
  componentUpdatesForEveryWindow,
  withClassVersion,
  withCompileTime,
  withEachBodyOnce,
  withInterpolationLists,
  withUpdatesForEveryClass,
  withUpdatesInSteps,
} from './component-updates.mts';
import { designImportersOf } from './design-importers.mts';
import { reachFrameModals } from './design-modals.mts';
import { followFolder } from './design-root-wait.mts';
import {
  isDesignModule,
  isDesignScript,
  isFreePageFile,
  isInsideProduct,
  isWorkspacePackageFile,
} from './design-source-fence.mts';
import { holdDesignWrites, sourceOf } from './design-write-hold.mts';
import { closeWatchGaps } from './design-watch-gaps.mts';
import { staleTemplateOf, withoutOwnClasses } from './design-own-classes.mts';
import { designTailwindCssOf } from './design-tailwind.mts';
import { runtimeErrorPlaceOf } from './runtime-error-place.mts';
import { reachDrawingIds } from './design-drawing-ids.mts';
import { designCssOf } from './src/app/design-css.ts';
import { DESIGN_DEVICES } from './src/app/design-devices.ts';
import { fsUrlOf } from './src/canvas/design-frame-urls.ts';
import type { DevEnvironment, FSWatcher, HmrContext, Plugin, PluginOption, ViteDevServer } from 'vite';

const DESIGN_DIR = '/.ethlete/design/';

const isDesignStyle = (file: string | undefined): file is string =>
  !!file?.includes(DESIGN_DIR) && file.endsWith('.css');

const TAILWIND_ENTRY = '/src/canvas/design-tailwind.css';
const isTailwindEntry = (file: string | undefined): file is string => !!file?.endsWith(TAILWIND_ENTRY);

const designRootOf = (project: string) => resolve(project, '.ethlete/design');

let designRoots: string[] = process.env['STUDIO_V3_PROJECT'] ? [designRootOf(process.env['STUDIO_V3_PROJECT'])] : [];

const productDirOf = (file: string) => {
  const at = file.indexOf(DESIGN_DIR) + DESIGN_DIR.length;
  const product = file.slice(at).split('/')[0] ?? '';

  return file.slice(0, at) + product;
};

const TAILWIND_PACKAGE = realpathSync(fileURLToPath(new URL('../../node_modules/tailwindcss', import.meta.url)));

const isTailwindPackageFile = (file: string) => {
  try {
    return realpathSync(file).startsWith(`${TAILWIND_PACKAGE}/`);
  } catch {
    return false;
  }
};

const isWrapper = (node: ChildNode['parent'] | Document): node is AtRule | Rule =>
  node?.type === 'atrule' || node?.type === 'rule';

const removeWithEmptyWrappers = (node: ChildNode) => {
  let parent: ChildNode['parent'] | Document = node.parent;
  node.remove();
  while (isWrapper(parent) && parent.nodes?.length === 0) {
    const wrapper: AtRule | Rule = parent;
    parent = wrapper.parent;
    wrapper.remove();
  }
};

const isTailwindImported = (node: ChildNode | Container) => {
  const from = node.source?.input.file;

  return !!from && isTailwindPackageFile(from);
};

const DESIGN_TAILWIND_FILE = fileURLToPath(new URL(`.${TAILWIND_ENTRY}`, import.meta.url));

const referencingDesignTailwind = (root: Root) => {
  const imported: ChildNode[] = [];
  root.walk((node) => {
    if (isTailwindImported(node) && !(node.parent && node.parent !== root && isTailwindImported(node.parent))) {
      imported.push(node);
    }
  });
  if (imported.length === 0) return;
  for (const node of imported) removeWithEmptyWrappers(node);
  root.prepend(new AtRule({ name: 'reference', params: JSON.stringify(DESIGN_TAILWIND_FILE) }));
};

/**
 * Rewrites a design component's css file for its canvas frame (`designCssOf`) before Angular scopes it. An
 * `@import "tailwindcss"` or `tailwindcss/*` becomes a `@reference` to the frame-aware design Tailwind the canvas
 * already loads, so `@apply` and `theme()` resolve against it and no second utility sheet is emitted.
 */
export function designStyles() {
  return {
    postcssPlugin: 'studio-design-styles',
    Once(root: Root) {
      const file = root.source?.input.file;
      if (!isDesignStyle(file)) return;
      const product = productDirOf(file);
      root.walk((node) => {
        const from = node.source?.input.file;
        if (from && !isInsideProduct(from, product) && !isWorkspacePackageFile(from)) {
          throw new Error(`Studio lehnt dieses Design-Stylesheet ab: "${from}" zeigt aus dem Produktordner heraus.`);
        }
      });
      if (!isInsideProduct(file, product)) {
        throw new Error(`Studio lehnt dieses Design-Stylesheet ab: "${file}" zeigt aus dem Produktordner heraus.`);
      }
      referencingDesignTailwind(root);
    },
    // Runs after Tailwind (a later plugin's `Once`), so the media queries and viewport units `@apply` emits are
    // rewritten for the frame too.
    OnceExit(root: Root) {
      const file = root.source?.input.file;
      if (!isDesignStyle(file)) return;
      const product = productDirOf(file);
      root.walkAtRules('reference', (rule) => {
        rule.remove();
      });
      const css = designCssOf(root.toString(), {
        devices: DESIGN_DEVICES,
        assetUrlOf: (path) => fsUrlOf(`${product}/${path}`),
        freePage: isFreePageFile(file),
      });
      root.removeAll();
      root.append(parse(css, { from: file }).nodes);
      reachDrawingIds(root);
      reachFrameModals(root);
    },
  };
}

let designSourceRevision = 0;

/** Gives the design Tailwind entry the design folders of the open project as its `@source`, in the css text itself: Tailwind reuses its compiler and scanner, and so keeps removed utilities, while the input css is unchanged: a revision comment changes it after each design file change. */
export function designTailwindSources(): Plugin {
  return {
    name: 'studio-design-tailwind-sources',
    enforce: 'pre',
    transform(code, id) {
      if (!isTailwindEntry(id.split('?')[0]) || !designRoots.length) return;
      const sources = designRoots.map(
        (root) =>
          `@source ${JSON.stringify(`${root}/**/*.{html,ts,mts,cts,tsx,js,mjs,cjs,jsx}`)};\n@source not ${JSON.stringify(`${root}/*/{pages,elements,components}/*/previous`)};\n`,
      );

      return `${code}\n${sources.join('')}/* design sources ${designSourceRevision} */\n`;
    },
  };
}

/** Rewrites the design Tailwind entry's generated sheet for its canvas frames (`designTailwindCssOf`); runs after Tailwind. */
export function designTailwindOutput() {
  return {
    postcssPlugin: 'studio-design-tailwind-output',
    OnceExit(root: Root) {
      const file = root.source?.input.file;
      if (!isTailwindEntry(file)) return;
      const css = designTailwindCssOf(root.toString());
      root.removeAll();
      root.append(withoutOwnClasses(parse(css, { from: file })).nodes);
      reachDrawingIds(root);
      reachFrameModals(root);
    },
  };
}

const CHANGE_SETTLE_MS = 100;

const stampOf = (file: string) => {
  const stats = statSync(file, { bigint: true, throwIfNoEntry: false });

  return stats ? `${stats.ino}:${stats.size}:${stats.mtimeNs}` : null;
};

// Workaround: chokidar drops a second `change` of a path within 50 ms of the first (`_throttle` in its `_emit`) and
// never sends it later, so a quick second save would leave Vite serving the first one.
const settleDesignChanges = (watcher: FSWatcher) => {
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  watcher.on('change', (file: string) => {
    if (!file.includes(DESIGN_DIR)) return;
    const before = stampOf(file);
    clearTimeout(pending.get(file));
    const timer = setTimeout(() => {
      pending.delete(file);
      const after = stampOf(file);
      if (after && after !== before) watcher.emit('change', file);
    }, CHANGE_SETTLE_MS);
    timer.unref();
    pending.set(file, timer);
  });
};

type DesignRootMessage = { type?: string; root?: string; shown?: string };

const closedRoots = new Set<string>();
/** The files that stood in a design folder when its watch began, with their stamps: the first `add` of each is no news. */
const listedFiles = new Map<string, string | null>();
const WATCHER_FILE_EVENTS = new Set(['change', 'add', 'unlink', 'addDir', 'unlinkDir']);

const isTemporaryFile = (file: string) => file.includes(DESIGN_DIR) && file.endsWith('.tmp');

const isInsideRoot = (file: string, root: string) => file === root || file.startsWith(`${root}/`);

const fenceDesignFiles = (watcher: FSWatcher) => {
  // Vite adds each file its css depends on. chokidar takes such a file as known, so one that is new would never be
  // reported by the watch of its design folder.
  const add = watcher.add.bind(watcher) as (paths: string | readonly string[], ...rest: unknown[]) => FSWatcher;
  watcher.add = ((paths: string | readonly string[], ...rest: unknown[]) =>
    add(
      [paths].flat().filter((path) => !designRoots.some((root) => path !== root && isInsideRoot(path, root))),
      ...rest,
    )) as typeof watcher.add;
  const emit = watcher.emit.bind(watcher);
  watcher.emit = ((event: string, file?: unknown, ...rest: unknown[]) => {
    if (typeof file === 'string' && listedFiles.has(file) && WATCHER_FILE_EVENTS.has(event)) {
      const listed = listedFiles.get(file);
      listedFiles.delete(file);
      if (event === 'add' && listed === stampOf(file)) return false;
    }
    if (
      WATCHER_FILE_EVENTS.has(event) &&
      typeof file === 'string' &&
      (isTemporaryFile(file) || [...closedRoots].some((root) => isInsideRoot(file, root)))
    ) {
      return false;
    }

    return emit(event, file, ...rest);
  }) as typeof watcher.emit;
};

const allowDesignRoots = (server: ViteDevServer, projects: string[], previous: string[]) => {
  const roots = projects.map(designRootOf);
  const closed = previous.filter((root) => !roots.includes(root));
  for (const config of [server.config, server.environments.client?.config]) {
    const allow = config?.server.fs.allow;
    if (!allow) continue;
    for (const root of closed) {
      const old = allow.indexOf(root);
      if (old !== -1) allow.splice(old, 1);
    }
    for (const root of roots) if (!allow.includes(root)) allow.push(root);
  }

  for (const root of roots) closedRoots.delete(root);
  for (const root of closed) {
    closedRoots.add(root);
    server.watcher?.unwatch(root);
  }
  designRoots = roots;

  return roots;
};

const refreshDesignTailwind = (environment: DevEnvironment, timestamp = Date.now()) => {
  const entry = `${environment.config.root}${TAILWIND_ENTRY}`;
  for (const module of environment.moduleGraph.getModulesByFile(entry) ?? []) {
    environment.moduleGraph.invalidateModule(module);
    environment.hot.send({
      type: 'update',
      updates: [
        {
          type: 'js-update',
          path: module.url,
          acceptedPath: module.url,
          timestamp,
          firstInvalidatedBy: module.url,
        },
      ],
    });
  }
};

const listFiles = (root: string) => {
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    const file = join(entry.parentPath, entry.name);
    listedFiles.set(file, stampOf(file));
  }
};

/** Watches the folder that stands at `root`, also one made after the project opened or in the place of a deleted one. */
const watchDesignRoot = (server: ViteDevServer, root: string) => {
  // Workaround: chokidar 3 never reports a file that is written while it reads an added folder for the first time, and
  // keeps the watches of a folder that was deleted and made again before it looked. Its internal `add` and `_remove`
  // report both.
  const watcher = server.watcher as unknown as {
    add: (path: string, origin: undefined, isInternal: true) => void;
    _remove?: (folder: string, name: string) => void;
  };
  if (!watcher) return () => undefined;

  return followFolder(root, {
    appeared: () => {
      try {
        listFiles(root);
      } catch {
        // A folder deleted during the read: chokidar reports what still stands.
      }
      watcher.add(root, undefined, true);
      designSourceRevision += 1;
      refreshDesignTailwind(server.environments.client);
    },
    gone: () => watcher._remove?.(dirname(root), basename(root)),
  });
};

let designServer: ViteDevServer | null = null;
let angularHotUpdate: ((context: HmrContext) => unknown) | null = null;
let angularReadAgain: ((file: string, server: ViteDevServer) => Promise<unknown>) | null = null;

/** The design component file of an `angular:invalidate` id (`<file>@<class>`, URI-encoded), or `null` for any other component. */
const designFileOfInvalidation = (id: unknown) => {
  if (typeof id !== 'string') return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(id);
  } catch {
    return null;
  }
  const at = decoded.lastIndexOf('@');
  const file = at > 0 ? decoded.slice(0, at) : decoded;

  return isDesignModule(file) ? file : null;
};

type InvalidateData = { id?: unknown; message?: unknown };
type InvalidateListener = (data: InvalidateData, ...rest: unknown[]) => void;

/** Mounts the frames of a design component again after a failed update; `false` for any other component. */
const remountInvalidated = (server: ViteDevServer, data: InvalidateData | undefined) => {
  const file = designFileOfInvalidation(data?.id);
  if (!file) return false;
  server.config.logger.warn(`[Studio] design template update failed for ${file}; its frames mount again`);
  const environment = server.environments.client;
  const modules = environment.moduleGraph.getModulesByFile(file) ?? [];
  const importers = [...designImportersOf(modules, isDesignModule)];
  const at = Date.now();
  for (const module of modules) environment.moduleGraph.invalidateModule(module, new Set(), at, true);
  environment.hot.send({
    type: 'custom',
    event: 'studio:design-changed',
    data: { file, at, importers },
  });

  return true;
};

/**
 * `server` as the Angular plugin sees it: an `angular:invalidate` of a design component stops here in both directions.
 * The compiled component itself reloads its window when the server sends it that event.
 */
const withoutDesignInvalidations = (server: ViteDevServer): ViteDevServer => {
  const { ws } = server;
  const on = (event: string, listener: InvalidateListener) =>
    (ws.on as (...args: unknown[]) => void)(
      event,
      event === 'angular:invalidate'
        ? (data: InvalidateData, ...rest: unknown[]) => {
            if (!remountInvalidated(server, data)) listener(data, ...rest);
          }
        : listener,
    );
  const send = (message: { event?: string; data?: InvalidateData } | string, ...rest: unknown[]) => {
    if (
      typeof message !== 'string' &&
      message.event === 'angular:invalidate' &&
      remountInvalidated(server, message.data)
    )
      return;
    (ws.send as (...args: unknown[]) => void)(message, ...rest);
  };

  return Object.create(server, { ws: { value: Object.create(ws, { on: { value: on }, send: { value: send } }) } });
};

const withDesignInvalidations = (
  plugin: Plugin,
  componentUpdatesOf: ReturnType<typeof componentUpdatesForEveryWindow>['middlewareOf'],
) => {
  const configure = plugin.configureServer;
  if (typeof configure !== 'function') return;
  plugin.configureServer = function (server) {
    server.middlewares.use(componentUpdatesOf(server));

    return configure.call(this, withoutDesignInvalidations(server));
  };
};

const compiledSources = new Map<string, string>();

const sourceTextOf = (file: string) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

type SeenFile = { stamp: string | null; content: string | null; version: number };

const seenFiles = new Map<string, SeenFile>();
let newestVersion = 0;

const contentHashOf = (file: string) => {
  try {
    return createHash('sha1').update(readFileSync(file)).digest('hex');
  } catch {
    return null;
  }
};

/** What `file` holds now; the version is a new one only when its content is not the one seen last. */
const seenNow = (file: string): SeenFile => {
  const seen = seenFiles.get(file);
  const stamp = stampOf(file);
  if (seen?.stamp === stamp) return seen;
  const content = contentHashOf(file);

  return { stamp, content, version: seen?.content === content ? seen.version : newestVersion + 1 };
};

const see = (file: string) => {
  const seen = seenNow(file);
  newestVersion = Math.max(newestVersion, seen.version);
  seenFiles.set(file, seen);
};

const filesIn = (folder: string) => {
  try {
    return readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !isTemporaryFile(`${folder}/${entry.name}`))
      .map((entry) => `${folder}/${entry.name}`);
  } catch {
    return [];
  }
};

const versionOfFolder = (folder: string) =>
  Math.max(0, ...[...seenFiles].filter(([file]) => dirname(file) === folder).map(([, { version }]) => version));

/** The version of the files in the folder of `source`, read now. */
const readVersionOf = (source: string) => {
  const folder = dirname(source);
  filesIn(folder).forEach(see);

  return versionOfFolder(folder);
};

/**
 * The version of the files that a compile of the class `source` from `code` starting now reads. A changed template or
 * stylesheet whose event is still to come is read again first: the plugin would compile its old text.
 */
const compiledVersionOf = async (source: string, code: string) => {
  const folder = dirname(source);
  for (const file of filesIn(folder)) {
    if (file === source ? sourceTextOf(file) !== code : isDesignModule(file)) continue;
    const seen = seenFiles.get(file);
    const isChanged = !!seen && seenNow(file).version !== seen.version;
    see(file);
    if (isChanged && file !== source && designServer) await angularReadAgain?.(file, designServer);
  }

  return versionOfFolder(folder);
};

const resourceChanges = new Map<string, { at: number; server: ViteDevServer }>();

/** Workaround: a compile that read a template before its change caches the old text after that change cleared it (@oxc-angular/vite 0.0.46, `resourceCache`). */
const readChangedAgain = async (source: string, compiledAt: number) => {
  for (const [file, { at, server }] of resourceChanges) {
    if (at >= compiledAt && sourceOf(file) === source) await angularReadAgain?.(file, server);
  }
};

const compiledClassOf = (file: string) => {
  const source = sourceOf(file);

  return source === file ? undefined : compiledSources.get(source);
};

const isClassReplaced = (file: string, compiled = compiledClassOf(file)) => {
  const source = sourceOf(file);
  const text = compiled === undefined ? null : sourceTextOf(source);

  return text !== null && text !== compiled;
};

const CLASS_EVENT_MS = 1_000;
const awaitedClasses = new Set<string>();
const componentHashOf = (source: string) =>
  filesIn(dirname(source))
    .filter((file) => sourceOf(file) === source)
    .sort()
    .map((file) => `${file}:${contentHashOf(file)}`)
    .join('\n');

type ToldSource = {
  /** The texts compiled since the frames were told; `null` stands for a failure. */
  compiled: Set<string | null>;
  hasSkipped: boolean;
  /** The component as the frames were told of it; `null` once it held anything else. */
  hash: string | null;
};

const toldSources = new Map<string, ToldSource>();
/** The component as every compile before the frames were told of it read it; `null` once it held anything else. */
const untoldHashes = new Map<string, string | null>();

const noteHash = (source: string) => {
  const told = toldSources.get(source);
  if (!told && !untoldHashes.get(source)) return;
  const hash = componentHashOf(source);
  if (told && told.hash !== hash) told.hash = null;
  if (!told && untoldHashes.get(source) !== hash) untoldHashes.set(source, null);
};

/** One landing can write a file twice and report one write twice; the frames told of this content have nothing new to draw. */
const isTold = (source: string) => {
  const told = toldSources.get(source);
  noteHash(source);

  return !!told?.hash && !told.compiled.has(null);
};

/** Told frames that have not compiled yet read the file as it stands then. A source Angular never compiled has no noted text to compare. */
const isDrawnOrAwaited = (file: string) => {
  const told = toldSources.get(file);
  if (!told || (!isTold(file) && !compiledSources.has(file))) return false;
  const text = sourceTextOf(file);
  if ([...told.compiled].some((compiled) => compiled !== text)) return false;
  told.hasSkipped = true;

  return true;
};

/** A compile that read the file before a write starts after the event of that write was skipped for it. */
const noteCompile = (file: string, code: string) => {
  const told = toldSources.get(file);
  if (!told) {
    noteHash(file);
    if (sourceTextOf(file) !== code) untoldHashes.set(file, null);
    else if (!untoldHashes.has(file)) untoldHashes.set(file, componentHashOf(file));
    return;
  }
  told.compiled.add(code);
  noteHash(file);
  if (!told.hasSkipped) return;
  told.hasSkipped = false;
  const text = sourceTextOf(file);
  if (text !== null && text !== code) designServer?.watcher.emit('change', file);
};

/** The event of a file can come after the frames drew it, and one write can come as several events. */
const isDrawn = (source: string) => {
  const told = toldSources.get(source);
  if (told) return !!told.compiled.size && isTold(source);
  noteHash(source);

  return !!untoldHashes.get(source);
};

/** The event of a component source that changed while another project was open never comes. */
const awaitClassChange = (file: string, server: ViteDevServer) => {
  const source = sourceOf(file);
  // The class file can get its compiled text back before its event, which must still draw the changed `file`.
  if (toldSources.get(source)?.compiled.size) toldSources.delete(source);
  if (awaitedClasses.has(source)) return;
  awaitedClasses.add(source);
  setTimeout(() => {
    awaitedClasses.delete(source);
    if (isClassReplaced(file)) server.watcher?.emit('change', source);
  }, CLASS_EVENT_MS).unref();
};

type Transform = (this: unknown, code: string, ...rest: unknown[]) => Promise<{ code?: string } | undefined>;

const withCompileTimes = (plugin: Plugin, classCompiles: (file: string) => void) => {
  const hook = plugin.transform;
  if (typeof hook !== 'object') return;
  const compile = hook.handler as unknown as Transform;
  const handler: Transform = async function (code, ...rest) {
    const file = String(rest[0]).split('?')[0] ?? '';
    const version = isDesignModule(file) ? await compiledVersionOf(file, code) : null;
    const compiledAt = Date.now();
    if (isDesignModule(file)) {
      compiledSources.set(file, code);
      noteCompile(file, code);
    }
    classCompiles(file);
    const result = await compile.call(this, code, ...rest).finally(() => readChangedAgain(file, compiledAt));
    if (!result?.code) return result;

    const compiled = withEachBodyOnce(withInterpolationLists(result.code));

    const updated = withUpdatesInSteps(withUpdatesForEveryClass(withCompileTime(compiled, compiledAt)));

    return { ...result, code: version === null ? updated : withClassVersion(updated, { file, version }) };
  };
  hook.handler = handler as unknown as typeof hook.handler;
};

/** Mutes the full reload the Angular plugin sends for a design component's `.ts` or failed template update; Studio re-creates that one component's frames instead. */
export function withoutDesignReloads(plugins: PluginOption[]): PluginOption[] {
  for (const plugin of plugins.flat(5) as Plugin[]) {
    const hook = plugin?.handleHotUpdate;
    if (typeof hook !== 'function' || !plugin.name?.includes('angular')) continue;
    const { hotUpdate, readAgain, classCompiles, middlewareOf } = componentUpdatesForEveryWindow(
      (context) => (hook as (this: unknown, ctx: HmrContext) => unknown).call(plugin, context),
      (file, server) => {
        const compiled = compiledClassOf(file);

        return () => {
          if (isClassReplaced(file)) awaitClassChange(file, server);

          return isClassReplaced(file, compiled);
        };
      },
      readVersionOf,
      // The page of a variant draws the template of another folder, which its own hash does not hold.
      ({ source, file }) => sourceOf(file) === source && isDesignModule(source) && isDrawn(source),
    );
    // Ordering: the old class cannot draw this template. The change of its class re-creates the frames.
    const update = (context: HmrContext) => {
      const { file, server } = context;
      if (!file.includes(DESIGN_DIR)) return hotUpdate(context);
      resourceChanges.set(file, { at: Date.now(), server });

      const isReplaced = isClassReplaced(file);
      if (isReplaced) awaitClassChange(file, server);

      return isReplaced || isClassBehind(file) ? readAgain(file, server).then(() => []) : hotUpdate(context);
    };
    angularHotUpdate = update;
    angularReadAgain = readAgain;
    plugin.handleHotUpdate = (context) => {
      if (isDesignScript(context.file)) return [];

      return update(context) as never;
    };
    withCompileTimes(plugin, classCompiles);
    withDesignInvalidations(plugin, middlewareOf);
  }

  return plugins;
}

const FAILURE_QUERY = 'studio-failure';
/** The design sources that did not compile, and whether an import was missing: Vite forgets that with any event that invalidates them. */
const failedSources = new Map<string, { missesImport: boolean }>();
type FailedFrame = { drawn: { folder: string; version: number }[]; mountedAt: number };

/** The pages whose frame shows a runtime error, with the version of each folder they draw. */
const failedFrames = new Map<string, FailedFrame>();
const folderEvents = new Map<string, number>();

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const missesImportOf = (message: string) => message.includes('Failed to resolve import');

/** Ordering: a failed import is noted as it fails. The new file it misses can come before the frame asks for the reason, and that question compiles the source again without an error. */
const noteMissedImports = (environment: DevEnvironment) => {
  const transformRequest = environment.transformRequest.bind(environment);
  environment.transformRequest = async (url, ...rest) => {
    try {
      return await transformRequest(url, ...rest);
    } catch (error) {
      const file = missesImportOf(messageOf(error)) && (await environment.moduleGraph.getModuleByUrl(url))?.file;
      if (file && isDesignModule(file)) failedSources.set(file, { missesImport: true });
      throw error;
    }
  };
};

/** Mounts the frames of a `source` that did not compile again. */
const remountSource = (environment: DevEnvironment, { source, at }: { source: string; at: number }) => {
  failedSources.delete(source);
  const modules = [...(environment.moduleGraph.getModulesByFile(source) ?? [])];
  const importers = [...designImportersOf(modules, isDesignModule)];
  for (const module of modules) environment.moduleGraph.invalidateModule(module, new Set(), at, true);
  environment.hot.send({ type: 'custom', event: 'studio:design-changed', data: { file: source, at, importers } });
};

/** The first design source in the imports of `file` that does not compile, with its error; null when all of them do. */
const failureOf = async (environment: DevEnvironment, file: string) => {
  const waiting = [...(environment.moduleGraph.getModulesByFile(file) ?? [])];
  const seen = new Set(waiting);
  for (const module of waiting) {
    try {
      await environment.transformRequest(module.url);
    } catch (error) {
      const message = messageOf(error);
      failedSources.set(module.file ?? file, { missesImport: missesImportOf(message) });
      toldSources.get(module.file ?? file)?.compiled.add(null);
      untoldHashes.delete(module.file ?? file);

      return { file: module.file ?? file, message };
    }
    for (const imported of module.importedModules) {
      if (seen.has(imported) || !imported.file || !isDesignModule(imported.file)) continue;
      seen.add(imported);
      waiting.push(imported);
    }
  }
  for (const source of new Set(waiting.flatMap((module) => module.file ?? []))) {
    if (failedSources.get(source)?.missesImport) remountSource(environment, { source, at: Date.now() });
  }

  return null;
};

/** The `paths` whose component still exists: the frames of a deleted one keep their picture until the canvas takes them away. */
const withSource = (paths: string[]) =>
  paths.filter((path) => existsSync(isDesignModule(path) ? path : sourceOf(path)));

/** Mounts the frames again whose design source did not compile, once `file` in its folder changes or a new file may be the import it misses: no update reaches them. */
const remountFailed = (
  environment: DevEnvironment,
  { file, at, isNew }: { file: string; at: number; isNew: boolean },
) => {
  for (const [source, { missesImport }] of failedSources) {
    const modules = [...(environment.moduleGraph.getModulesByFile(source) ?? [])];
    const isAwaited = isNew && missesImport && source !== file && !modules.some((module) => module.transformResult);
    if ((isDesignModule(file) || dirname(source) !== dirname(file)) && !isAwaited) continue;
    remountSource(environment, { source, at });
  }
};

/** Mounts the frames of `source` that show a runtime error again: an update in place leaves the error standing. */
const remountFailedFrames = (environment: DevEnvironment, source: string) => {
  const folders = failedFrames.get(source)?.drawn.map(({ folder }) => folder) ?? [];
  failedFrames.delete(source);
  const at = Date.now();
  for (const [file, modules] of environment.moduleGraph.fileToModulesMap) {
    if (!isDesignModule(file) || !folders.includes(dirname(file))) continue;
    for (const module of modules) environment.moduleGraph.invalidateModule(module, new Set(), at, true);
  }
  environment.hot.send({
    type: 'custom',
    event: 'studio:design-changed',
    data: { file: source, at, importers: [], onlyFailed: true },
  });
};

/** Whether the files changed since `frame` drew them: one write can send its event twice, the second after the draw. */
const isBehind = ({ drawn, mountedAt }: FailedFrame) =>
  drawn.some(({ folder, version }) => versionOfFolder(folder) > version && (folderEvents.get(folder) ?? 0) > mountedAt);

const noteFolderChange = (environment: DevEnvironment, file: string) => {
  see(file);
  folderEvents.set(dirname(file), Date.now());
  for (const [source, frame] of failedFrames) {
    if (isBehind(frame)) remountFailedFrames(environment, source);
  }
};

/** Takes the frames that show a runtime error; one whose files changed since it drew them is mounted again at once. */
const listenForFailedFrames = (environment: DevEnvironment) =>
  environment.hot.on('studio:design-failed', ({ file, drawn, mountedAt }: FailedFrame & { file: string }) => {
    if (!isDesignModule(file)) return;
    const frame = {
      drawn: drawn.map(({ folder, version }) => ({ folder: folder.replace(/\/$/u, ''), version })),
      mountedAt,
    };
    failedFrames.set(file, frame);
    if (isBehind(frame)) remountFailedFrames(environment, file);
  });

/** The version the class `source` draws once it has every change of its files; `null` while the source itself waits to be compiled again. */
const standingVersionOf = (source: string) => {
  const compiled = compiledSources.get(source);
  if (compiled !== undefined && compiled !== sourceTextOf(source)) return null;
  // Only looked at, never noted as seen: the next compile must still read a changed file again.
  const versions = filesIn(dirname(source)).flatMap((file) =>
    file !== source && sourceOf(file) === source ? [seenNow(file).version] : [],
  );

  return Math.max(0, ...versions);
};

/** Answers which version each class behind a page draws once it has the files as they stand now: their events come later. */
const listenForStandingVersions = (environment: DevEnvironment) =>
  environment.hot.on('studio:design-standing', ({ file }: { file: string }, client) => {
    if (!isDesignModule(file)) return;
    const waiting = [...(environment.moduleGraph.getModulesByFile(file) ?? [])];
    const seen = new Set(waiting);
    for (const module of waiting) {
      for (const imported of module.importedModules) {
        if (seen.has(imported) || !imported.file || !isDesignModule(imported.file)) continue;
        seen.add(imported);
        waiting.push(imported);
      }
    }
    const sources = new Set(waiting.flatMap((module) => module.file ?? []));
    const versions = Object.fromEntries([...sources].map((source) => [source, standingVersionOf(source)]));
    client.send('studio:design-standing', { file, versions });
  });

/** Answers why a design source could not be imported: the browser itself only says that the fetch failed. */
const serveDesignFailures = (server: ViteDevServer) =>
  server.middlewares.use((request, response, next) => {
    const { pathname, searchParams } = new URL(request.url ?? '/', 'http://localhost');
    if (!searchParams.has(FAILURE_QUERY) || !pathname.startsWith('/@fs/')) return next();
    const path = decodeURIComponent(pathname.slice('/@fs'.length));
    const file = /^\/[a-z]:/iu.test(path) ? path.slice(1) : path;
    if (!isDesignModule(file)) return next();
    failureOf(server.environments.client, file).then((failure) => {
      response.setHeader('Content-Type', 'application/json');
      response.setHeader('Cache-Control', 'no-store');
      response.end(JSON.stringify(failure));
    }, next);
  });

const PLACE_PATH = '/@studio/error-place';

/** The design component whose compiled code `url` serves: its module, or an update of its template. */
const designFileOfCode = ({ pathname, searchParams }: URL) => {
  if (pathname.endsWith('/@ng/component')) return designFileOfInvalidation(searchParams.get('c'));
  if (!pathname.startsWith('/@fs/')) return null;
  const path = decodeURIComponent(pathname.slice('/@fs'.length));
  const file = /^\/[a-z]:/iu.test(path) ? path.slice(1) : path;

  return isDesignModule(file) ? file : null;
};

const templateFileOf = (file: string) => {
  const refs = [...readFileSync(file, 'utf8').matchAll(/\btemplateUrl:\s*(['"`])(.+?)\1/gu)];
  const ref = refs.length === 1 ? refs[0]?.[2] : null;

  return ref ? resolve(dirname(file), ref) : null;
};

/** Answers where in its html a design component threw, for the code position the browser names. */
const serveErrorPlaces = (server: ViteDevServer) =>
  server.middlewares.use((request, response, next) => {
    const { pathname, searchParams } = new URL(request.url ?? '/', 'http://localhost');
    if (pathname !== PLACE_PATH) return next();
    const code = new URL(searchParams.get('code') ?? '/', `http://${request.headers.host}`);
    const file = designFileOfCode(code);
    const template = file ? templateFileOf(file) : null;
    const place = template
      ? fetch(`http://${request.headers.host}${code.pathname}${code.search}`)
          .then((served) => served.text())
          .then((text) =>
            runtimeErrorPlaceOf({
              code: text,
              line: Number(searchParams.get('line')),
              column: Number(searchParams.get('column')),
              html: readFileSync(template, 'utf8'),
              message: searchParams.get('message') ?? '',
              isThrower: searchParams.has('thrower'),
            }),
          )
      : Promise.resolve(null);
    place.then((found) => {
      response.setHeader('Content-Type', 'application/json');
      response.setHeader('Cache-Control', 'no-store');
      response.end(JSON.stringify(found));
    }, next);
  });

/** Serves design components from the open project's design folder and sends `studio:design-changed` for an edited design `.ts`. */
export function designComponents(): Plugin {
  return {
    name: 'studio-design-components',
    configureServer(server) {
      noteMissedImports(server.environments.client);
      serveDesignFailures(server);
      serveErrorPlaces(server);
      listenForFailedFrames(server.environments.client);
      listenForStandingVersions(server.environments.client);
      // Ordering: in a design folder watched before this, a file made right after its new subfolder never reaches the page.
      if (server.watcher)
        closeWatchGaps(server.watcher, (folder) => designRoots.some((root) => isInsideRoot(folder, root)));
      const project = process.env['STUDIO_V3_PROJECT'];
      let allowed = project ? allowDesignRoots(server, [project], []) : [];
      let rootWaits = allowed.map((root) => watchDesignRoot(server, root));
      const endRootWaits = () => rootWaits.forEach((end) => end());
      if (server.watcher) {
        designServer = server;
        fenceDesignFiles(server.watcher);
        settleDesignChanges(server.watcher);
        holdDesignWrites(server.watcher, {
          replaced: async (file) => {
            resourceChanges.set(file, { at: Date.now(), server });
            if (!isTold(sourceOf(file))) toldSources.delete(sourceOf(file));
            server.environments.client.moduleGraph.onFileChange(file);
            await angularReadAgain?.(file, server);
          },
        });
      }
      const onMessage = (message: DesignRootMessage) => {
        if (message?.type !== 'studio:design-root' || !message.root) return;
        allowed = allowDesignRoots(server, [message.root, ...(message.shown ? [message.shown] : [])], allowed);
        endRootWaits();
        rootWaits = allowed.map((root) => watchDesignRoot(server, root));
        refreshDesignTailwind(server.environments.client);
        process.send?.({ type: 'studio:design-root-ready', root: message.root });
      };
      process.on('message', onMessage);
      server.httpServer?.once('close', () => {
        process.off('message', onMessage);
        endRootWaits();
      });
    },
    hotUpdate: {
      order: 'post',
      handler({ file, modules, timestamp, type, server }) {
        if (this.environment.name !== 'client') return;
        const stale = file.includes(DESIGN_DIR) ? staleTemplateOf(file) : null;
        if (stale && existsSync(stale)) {
          Promise.resolve(
            angularHotUpdate?.({ file: stale, modules: [], timestamp, server, read: async () => '' } as HmrContext),
          ).catch((error: unknown) => server?.config.logger.error(String(error)));
        }
        const template = (file.includes(DESIGN_DIR) && file.endsWith('.html')) || isDesignModule(file);
        if (template) designSourceRevision += 1;
        if (file.includes(DESIGN_DIR) && !isDesignModule(file)) noteHash(sourceOf(file));
        // Vite adds every module with a failed import to a created file, and reloads the window for one that nothing imports.
        const unresolved =
          type === 'create'
            ? modules.filter((module) => module.file !== file && isDesignModule(module.file ?? ''))
            : [];
        // Vite reloads the window for a module that nothing imports: a template whose component was deleted, or a file only
        // the css listed that is deleted and written again, as undo and redo do in a `previous` folder.
        const orphaned = file.includes(DESIGN_DIR)
          ? modules.filter((module) => !module.isSelfAccepting && module.importers?.size === 0)
          : [];
        remountFailed(this.environment, { file, at: Date.now(), isNew: type === 'create' });
        if (file.includes(DESIGN_DIR)) noteFolderChange(this.environment, file);
        if (isDesignModule(file)) refreshDesignTailwind(this.environment, timestamp);
        if (template && file.endsWith('.html')) {
          const isNews = type !== 'create' || !isDrawn(sourceOf(file));
          if (type === 'create' && isNews) {
            Promise.resolve(
              angularHotUpdate?.({ file, modules: [], timestamp, server, read: async () => '' } as HmrContext),
            ).catch((error: unknown) => server?.config.logger.error(String(error)));
          }
          const entry = `${this.environment.config.root}${TAILWIND_ENTRY}`;
          const imported = modules.filter(
            (module) =>
              !module.isSelfAccepting && !!module.importers && designImportersOf([module], isDesignModule).size > 0,
          );
          if (imported.length > 0 && isNews) {
            const importers = [...designImportersOf(imported, isDesignModule)];
            for (const module of imported) {
              this.environment.moduleGraph.invalidateModule(module, new Set(), timestamp, true);
            }
            const [first, ...others] = type === 'delete' ? withSource([file, ...importers]) : [file, ...importers];
            if (first) {
              this.environment.hot.send({
                type: 'custom',
                event: 'studio:design-changed',
                data: { file: first, at: Date.now(), importers: others },
              });
            }
          }
          for (const module of orphaned) {
            this.environment.moduleGraph.invalidateModule(module, new Set(), timestamp, true);
          }
          const reachable = [
            ...modules.filter((module) => !imported.includes(module) && !orphaned.includes(module)),
            ...(this.environment.moduleGraph.getModulesByFile(entry) ?? []),
          ];

          return reachable.filter(({ type }) => type === 'js');
        }
        if (!isDesignModule(file)) {
          for (const module of orphaned) {
            this.environment.moduleGraph.invalidateModule(module, new Set(), timestamp, true);
          }

          return modules.filter((module) => !unresolved.includes(module) && !orphaned.includes(module));
        }
        // Ordering: a frame told now would find no component. The write of the head sends an event of its own.
        if (type !== 'delete' && file.endsWith('.component.ts') && isHeadOpen(sourceTextOf(file) ?? '')) return [];
        if (type !== 'delete' && !toldSources.has(file) && isDrawn(file)) return [];
        if ((type === 'update' || (type === 'create' && isTold(file))) && isDrawnOrAwaited(file)) {
          // A variant the canvas took out never compiles, so only this event lets it in again.
          if (!toldSources.get(file)?.compiled.size) {
            this.environment.hot.send({ type: 'custom', event: 'studio:design-awaited', data: { file } });
          }

          return [];
        }
        // Ordering: the file can be back with other content by now, and its own event must still tell the frames.
        const hash = type === 'delete' ? null : componentHashOf(file);
        toldSources.set(file, { compiled: new Set(), hasSkipped: false, hash });
        untoldHashes.delete(file);
        const changed = this.environment.moduleGraph.getModulesByFile(file) ?? modules;
        const importers = [...designImportersOf(changed, isDesignModule)];
        // Ordering: Vite counts a change from before its hooks ran, and `isHmr` leaves that time alone. Without a second
        // invalidation the told frames join a compile that read the older text, and every later event counts as awaited.
        for (const module of changed) this.environment.moduleGraph.invalidateModule(module);
        for (const module of changed) this.environment.moduleGraph.invalidateModule(module, new Set(), timestamp, true);
        const [first = null, ...others] = type === 'delete' ? withSource(importers) : [file, ...importers];
        if (first) {
          this.environment.hot.send({
            type: 'custom',
            event: 'studio:design-changed',
            data: { file: first, at: Date.now(), importers: others },
          });
        }

        return [];
      },
    },
  };
}
