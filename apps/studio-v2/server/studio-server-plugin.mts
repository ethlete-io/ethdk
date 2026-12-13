import type { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  createServerModuleRunner,
  type DevEnvironment,
  type EnvironmentOptions,
  type HmrContext,
  type Logger,
  type Plugin,
  runnerImport,
  type ViteDevServer,
} from 'vite';
import type { ModuleRunner } from 'vite/module-runner';

/**
 * Loads Studio's server plugins through a Vite module runner instead of importing them into `vite.config.mts`, so a
 * changed server file is re-evaluated on the next request and never restarts the dev server. Import nothing of
 * Studio's own here: every import of this file is a config dependency, and a change to one restarts the server.
 */

export const STUDIO_SERVER_ENVIRONMENT = 'studio_server';

type Order = true | 'pre' | 'post';
type ProxiedHook = 'resolveId' | 'load' | 'transform' | 'hotUpdate' | 'transformIndexHtml';
export type PluginShape = { enforce?: 'pre' | 'post' } & Partial<Record<ProxiedHook, Order>>;

const PROXIED_HOOKS: readonly ProxiedHook[] = ['resolveId', 'load', 'transform', 'hotUpdate', 'transformIndexHtml'];
// `config` runs before the runner exists: vite.config.mts repeats what a server plugin's `config` hook returns.
const UNPROXIED_KEYS = new Set(['name', 'enforce', 'configureServer', 'config']);

/** The hook layout of every plugin the entry returns, by plugin name. A plugin with no hook here needs no entry. */
export const STUDIO_PLUGIN_SHAPES: Readonly<Record<string, PluginShape>> = {
  'studio-v2-project-sdk': { enforce: 'pre', resolveId: true, transform: true },
  'studio-v2-project-assets': { enforce: 'pre', resolveId: true },
  'studio-v2-product-samples': { enforce: 'pre', resolveId: true, transform: true },
  'studio-v2-product-fonts': { transformIndexHtml: true },
  'studio-v2-drawing-utilities': { transformIndexHtml: true },
  'studio-v2-sketch-part-hosts': { enforce: 'pre', transform: 'pre' },
  'studio-v2-sketch-store': { resolveId: 'pre', load: true, hotUpdate: 'post' },
  'studio-v2-own-component-ids': { enforce: 'post', transform: true },
  'studio-v2-state-targets': { enforce: 'post', transform: true },
};

type HotUpdateHook = (this: unknown, ctx: HmrContext) => unknown;
type Middleware = (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void;
type ErrorMiddleware = (
  error: unknown,
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
) => void;
type Route = { path: string; handle: Middleware | ErrorMiddleware };

export type StudioServer = {
  plugins: Plugin[];
  isolateProductSdk?: (code: string, id: string) => unknown;
  handleHotUpdate?: (hook: HotUpdateHook, context: unknown, ctx: HmrContext) => unknown;
};
type Entry = { studioServer: (options: never) => StudioServer };

type Generation = {
  number: number;
  namespace: unknown;
  server: StudioServer;
  byName: Map<string, Plugin>;
  routes: Route[];
  postRoutes: Route[];
  open: Set<ServerResponse>;
  offs: (() => void)[];
};

type HookObject = { order?: string | null; filter?: HookFilter; handler: (...args: unknown[]) => unknown };
type Pattern = RegExp | string | readonly (RegExp | string)[];
type PatternFilter = Pattern | { include?: Pattern; exclude?: Pattern };
type HookFilter = { id?: PatternFilter; code?: PatternFilter };

const hookOf = (plugin: Plugin | undefined, name: string): HookObject | null => {
  const hook = (plugin as Record<string, unknown> | undefined)?.[name];

  if (!hook) return null;

  return typeof hook === 'function' ? { handler: hook as HookObject['handler'] } : (hook as HookObject);
};

const anyMatches = (pattern: Pattern, value: string) =>
  (Array.isArray(pattern) ? pattern : [pattern]).some((one: RegExp | string) => {
    if (typeof one === 'string') return value.includes(one);

    one.lastIndex = 0;

    return one.test(value);
  });

const passes = (filter: PatternFilter | undefined, value: string | undefined) => {
  if (filter === undefined) return true;
  if (value === undefined) return false;
  if (typeof filter === 'string' || filter instanceof RegExp || Array.isArray(filter))
    return anyMatches(filter as Pattern, value);

  const { include, exclude } = filter as { include?: Pattern; exclude?: Pattern };

  if (exclude !== undefined && anyMatches(exclude, value)) return false;

  return include === undefined || anyMatches(include, value);
};

const passesFilter = (hook: ProxiedHook, filter: HookFilter | undefined, args: unknown[]) => {
  if (!filter) return true;
  if (hook === 'transform') return passes(filter.id, args[1] as string) && passes(filter.code, args[0] as string);
  if (hook === 'resolveId' || hook === 'load') return passes(filter.id, args[0] as string);

  return true;
};

/** Differences between the plugins the entry returns and `STUDIO_PLUGIN_SHAPES`; a difference needs a restart. */
export const shapeMismatchesOf = (plugins: readonly Plugin[], shapes = STUDIO_PLUGIN_SHAPES) =>
  plugins.flatMap((plugin) => {
    const shape = shapes[plugin.name];
    const record = plugin as unknown as Record<string, unknown>;
    const found: string[] = [];

    for (const key of Object.keys(record))
      if (!UNPROXIED_KEYS.has(key) && !(PROXIED_HOOKS as readonly string[]).includes(key))
        found.push(`${plugin.name}: hook ${key} is not proxied`);
    if ((plugin.enforce ?? undefined) !== shape?.enforce)
      found.push(`${plugin.name}: enforce ${plugin.enforce ?? 'none'}, shape ${shape?.enforce ?? 'none'}`);
    for (const hook of PROXIED_HOOKS) {
      const real = hookOf(plugin, hook);
      const order = shape?.[hook];
      const realOrder = real ? (real.order ?? true) : undefined;

      if (realOrder !== order) found.push(`${plugin.name}: ${hook} ${String(realOrder)}, shape ${String(order)}`);
    }

    return found;
  });

const routePathOf = (path: string) => (path.endsWith('/') ? path.slice(0, -1) : path);

const routeMatches = (route: string, url: string) => {
  if (!route) return true;

  const path = url.split('?')[0] ?? '/';

  if (path.toLowerCase().slice(0, route.length) !== route.toLowerCase()) return false;

  const after = path[route.length];

  return !after || after === '/' || after === '.';
};

/** Runs `routes` with connect's semantics: a route's prefix is cut from `req.url` while it handles the request. */
const dispatch = (routes: Route[], req: IncomingMessage, res: ServerResponse, done: (error?: unknown) => void) => {
  const original = req.url ?? '/';
  let index = 0;

  const next = (error?: unknown): void => {
    req.url = original;

    const route = routes[index++];

    if (!route) return done(error);
    if (!routeMatches(route.path, original)) return next(error);
    if (route.path) {
      const rest = original.slice(route.path.length);

      req.url = rest.startsWith('/') ? rest : `/${rest}`;
    }

    const takesError = route.handle.length === 4;

    if (Boolean(error) !== takesError) return next(error);

    try {
      if (takesError) (route.handle as ErrorMiddleware)(error, req, res, next);
      else (route.handle as Middleware)(req, res, next);
    } catch (thrown) {
      next(thrown);
    }
  };

  next();
};

const LISTENER_METHODS = new Set(['on', 'addListener', 'prependListener', 'once', 'prependOnceListener']);

/** Forwards to `emitter`, and records every listener added through it so `offs` can remove them again. */
const trackedEmitter = <T extends object>(
  emitter: T,
  offs: (() => void)[],
  onAdd?: (event: string, fn: () => void) => void,
) => {
  const tracked: T = new Proxy(emitter, {
    get(target, key) {
      if (typeof key === 'string' && LISTENER_METHODS.has(key))
        return (event: string, listener: (...args: unknown[]) => void) => {
          (target as unknown as EventEmitter)[key as 'on'](event, listener);
          offs.push(() => (target as unknown as EventEmitter).off(event, listener));
          onAdd?.(event, listener);

          return tracked;
        };

      const value: unknown = Reflect.get(target, key, target);

      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    },
  });

  return tracked;
};

const listenerCountOf = (emitter: unknown) => {
  const events = emitter as EventEmitter | null | undefined;

  return events ? events.eventNames().reduce((sum, event) => sum + events.listenerCount(event), 0) : 0;
};

export type StudioServerHost = {
  /** The plugins for `vite.config.mts`: one proxy per entry plugin with hooks, plus the host that runs the rest. */
  plugins: Plugin[];
  /** The `environments` entry the runner evaluates the server plugins in. */
  environments: Record<string, EnvironmentOptions>;
  /** Runs the entry's `isolateProductSdk`. */
  isolateProductSdk: (code: string, id: string) => Promise<unknown>;
  /** Lets the entry's `handleHotUpdate` decide every `handleHotUpdate` of `plugins`. */
  withEntryHotUpdates: (plugins: Plugin[]) => Plugin[];
};

/**
 * `entry` exports `studioServer(options)`, which returns `{ plugins }`. Each plugin's `configureServer` runs again
 * whenever a file the entry imports changed: listeners it adds to the server, its watcher or its HTTP server are removed
 * and its open event streams are ended before the new evaluation takes over.
 */
export const studioServerHost = (entry: string, options: unknown): StudioServerHost => {
  let server: ViteDevServer | null = null;
  let runner: ModuleRunner | null = null;
  let root = process.cwd();
  let logger: Logger | null = null;
  let current: Generation | null = null;
  let loading: Promise<Generation> | null = null;
  let dirty = false;
  let failed = false;
  let lastChange = 0;
  let generations = 0;
  let closed = false;
  let callConfigure: (handler: (this: unknown, vite: unknown) => unknown, vite: unknown) => unknown = (handler, vite) =>
    handler.call(undefined, vite);

  const warn = (message: string) => (logger ? logger.warn(message) : console.warn(message));

  const dispose = (generation: Generation | null) => {
    if (!generation) return;

    for (const off of generation.offs.splice(0)) off();
    for (const res of generation.open) {
      if (!res.writableEnded && String(res.getHeader('content-type') ?? '').startsWith('text/event-stream')) {
        res.write('retry: 250\n\n');
        res.end();
      }
    }
    generation.open.clear();
  };

  const facadeOf = (vite: ViteDevServer, generation: Generation, routes: Route[]): ViteDevServer => {
    const middlewares = new Proxy(vite.middlewares, {
      get(target, key) {
        if (key !== 'use') return Reflect.get(target, key, target);

        const use = (path: string | Middleware, handle?: Middleware) => {
          routes.push(
            typeof path === 'string' && handle
              ? { path: routePathOf(path), handle }
              : { path: '', handle: path as Middleware },
          );

          return middlewares;
        };

        return use;
      },
    });
    const watcher = trackedEmitter(vite.watcher, generation.offs);
    const ws = trackedEmitter(vite.ws, generation.offs);
    const httpServer =
      vite.httpServer &&
      trackedEmitter(vite.httpServer, generation.offs, (event, listener) => {
        if (event === 'listening' && vite.httpServer?.listening) queueMicrotask(listener);
      });

    return new Proxy(vite, {
      get(target, key) {
        if (key === 'middlewares') return middlewares;
        if (key === 'watcher') return watcher;
        if (key === 'ws') return ws;
        if (key === 'httpServer') return httpServer;

        return Reflect.get(target, key, target);
      },
    });
  };

  const build = async (namespace: unknown): Promise<Generation> => {
    const studio = (namespace as Entry).studioServer(options as never);
    const generation: Generation = {
      number: ++generations,
      namespace,
      server: studio,
      byName: new Map(studio.plugins.map((plugin) => [plugin.name, plugin])),
      routes: [],
      postRoutes: [],
      open: new Set(),
      offs: [],
    };

    for (const mismatch of shapeMismatchesOf(studio.plugins))
      warn(`[studio-server] ${mismatch}: update STUDIO_PLUGIN_SHAPES and restart Studio.`);

    if (!server) return generation;

    const facade = facadeOf(server, generation, generation.routes);

    try {
      for (const plugin of studio.plugins) {
        const hook = hookOf(plugin, 'configureServer');
        const post = hook ? await callConfigure(hook.handler as never, facade) : undefined;

        if (typeof post === 'function')
          await (post as (vite: unknown) => unknown)(facadeOf(server, generation, generation.postRoutes));
      }
    } catch (error) {
      dispose(generation);
      throw error;
    }

    return generation;
  };

  const loadNamespace = async () => {
    if (closed) throw new Error('[studio-server] the dev server is closed.');
    if (runner) {
      if (dirty) {
        dirty = false;
        runner.evaluatedModules.clear();
      }

      return runner.import(entry);
    }

    return (await runnerImport(entry, { configFile: false, root, logLevel: 'error' })).module;
  };

  // A checkout writes files over a few hundred ms: evaluating in the middle of it would read half the new tree.
  const settled = async () => {
    const started = Date.now();

    while (Date.now() - lastChange < 150 && Date.now() - started < 2000)
      await new Promise((done) => setTimeout(done, 50));
  };

  const reload = async (): Promise<Generation> => {
    await settled();

    let namespace: unknown;

    try {
      namespace = await loadNamespace();
      failed = false;
    } catch (error) {
      failed = true;
      if (!current) throw error;
      warn(`[studio-server] keeps the last server code: ${String((error as Error).stack ?? error)}`);

      return current;
    }

    if (current && current.namespace === namespace) return current;

    let next: Generation;

    try {
      next = await build(namespace);
    } catch (error) {
      if (!current) throw error;
      warn(`[studio-server] keeps the last server code: ${String((error as Error).stack ?? error)}`);

      return current;
    }

    if (!closed) {
      dispose(current);
      current = next;
    } else dispose(next);

    return next;
  };

  const generation = (): Promise<Generation> => {
    if (current && !dirty) return Promise.resolve(current);

    loading ??= reload().finally(() => (loading = null));

    return loading;
  };

  const close = () => {
    if (closed) return;
    closed = true;
    dispose(current);
    current = null;
    void runner?.close();
    runner = null;
  };

  const proxyOf = (name: string, shape: PluginShape): Plugin => {
    const plugin: Record<string, unknown> = {
      name,
      applyToEnvironment: (environment: DevEnvironment) => environment.name !== STUDIO_SERVER_ENVIRONMENT,
    };

    if (shape.enforce) plugin['enforce'] = shape.enforce;

    for (const hook of PROXIED_HOOKS) {
      const order = shape[hook];

      if (!order) continue;

      plugin[hook] = {
        ...(order === true ? {} : { order }),
        async handler(this: unknown, ...args: unknown[]) {
          const real = hookOf((await generation()).byName.get(name), hook);

          if (!real || !passesFilter(hook, real.filter, args)) return undefined;

          return real.handler.apply(this, args);
        },
      };
    }

    return plugin as unknown as Plugin;
  };

  const trackOpen = (generationNow: Generation, res: ServerResponse) => {
    generationNow.open.add(res);
    res.once('close', () => generationNow.open.delete(res));
  };

  const host: Plugin = {
    name: 'studio-v2-server-host',
    configResolved(config) {
      root = config.root;
      logger = config.logger;
    },
    async configureServer(vite) {
      server = vite;
      callConfigure = (handler, vite) => handler.call(this, vite);
      runner = createServerModuleRunner(vite.environments[STUDIO_SERVER_ENVIRONMENT] as DevEnvironment, {
        hmr: false,
      });

      const markDirty = (file: string) => {
        if (!failed && !runner?.evaluatedModules.getModulesByFile(file)?.size) return;
        dirty = true;
        lastChange = Date.now();
      };

      vite.watcher.on('change', markDirty);
      vite.watcher.on('add', markDirty);
      vite.watcher.on('unlink', markDirty);
      vite.httpServer?.once('close', close);

      vite.middlewares.use('/api/studio-server', (req, res, next) => {
        if (req.method !== 'GET') return next();

        res.setHeader('content-type', 'application/json');
        res.end(
          JSON.stringify({
            generation: current?.number ?? 0,
            watcherListeners: listenerCountOf(vite.watcher),
            httpServerListeners: listenerCountOf(vite.httpServer),
            openStreams: current ? [...current.open].filter((open) => !open.writableEnded).length : 0,
            activeResources: process.getActiveResourcesInfo().filter((resource) => resource !== 'Timeout'),
          }),
        );
      });
      vite.middlewares.use((req, res, next) => {
        generation().then(
          (generationNow) => {
            trackOpen(generationNow, res);
            dispatch(generationNow.routes, req, res, next);
          },
          (error: unknown) => next(error),
        );
      });

      await generation();

      return () =>
        vite.middlewares.use((req, res, next) => {
          generation().then(
            (generationNow) => dispatch(generationNow.postRoutes, req, res, next),
            (error: unknown) => next(error),
          );
        });
    },
    closeBundle: close,
  };

  return {
    plugins: [...Object.entries(STUDIO_PLUGIN_SHAPES).map(([name, shape]) => proxyOf(name, shape)), host],
    environments: { [STUDIO_SERVER_ENVIRONMENT]: { consumer: 'server' } },
    isolateProductSdk: async (code, id) => (await generation()).server.isolateProductSdk?.(code, id) ?? null,
    withEntryHotUpdates: (plugins) => {
      for (const plugin of plugins) {
        const hook = plugin.handleHotUpdate;

        if (typeof hook !== 'function') continue;

        plugin.handleHotUpdate = async function (ctx) {
          const handle = (await generation()).server.handleHotUpdate;

          return handle ? handle(hook as HotUpdateHook, this, ctx) : (hook as HotUpdateHook).call(this, ctx);
        } as Plugin['handleHotUpdate'];
      }

      return plugins;
    },
  };
};
