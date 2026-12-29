import type { HmrContext, ViteDevServer } from 'vite';

const UPDATE_EVENT = 'angular:component-update';
const COMPONENT_ENDPOINT = '@ng/component';

type HotUpdate = (context: HmrContext) => unknown;
type Middleware = Extract<Parameters<ViteDevServer['middlewares']['use']>[0], (...args: never[]) => unknown>;
type Request = { url?: string };
type Response = { setHeader: (name: string, value: string) => unknown; end: (body?: string) => unknown };
type UpdateMessage = { event?: string; data?: { id: string; timestamp: number } };

type ComponentUpdate = {
  file: string;
  stamp: string;
  revision: number;
  answeredRevision: number;
  body: string;
  /** The version of the component's files that `body` was compiled from. */
  version: number;
  /** The version that brought `body`; a later one with the same `body` is drawn already. */
  bodyVersion: number;
  /** The stamp of the update that brought `body`; a class that asks for a later one has it and must not draw again. */
  bodyStamp: number;
  /** Whether a change came that no window asked for since `body`: the next class draws it itself. */
  isUnanswered: boolean;
  /** Whether a newer class drew something else than `body`, so the same `body` again is news for its frames. */
  isRedrawn: boolean;
  answering: Promise<void>;
};

const withServer = (context: HmrContext, overrides: Record<string, unknown>): HmrContext => ({
  ...context,
  server: Object.create(
    context.server,
    Object.fromEntries(Object.entries(overrides).map(([key, value]) => [key, { value }])),
  ) as ViteDevServer,
});

const answer = (response: Response, body: string) => {
  response.setHeader('Content-Type', 'text/javascript');
  response.setHeader('Cache-Control', 'no-cache');
  response.end(body);
};

const FIRST_LOAD = /(_HmrLoad\()Date\.now\(\)\)/gu;

/** Makes each component in compiled `code` name, in its first request for updates, when its compile started. */
export const withCompileTime = (code: string, compiledAt: number) =>
  code.replace(FIRST_LOAD, `$1Date.now() + '-${compiledAt}')`);

const notingDrawn = (code: string, { file, version }: { file: string; version: string }) => {
  const name = JSON.stringify(file);
  const count = `\n((draws, file) => { draws[file] = (draws[file] ?? 0) + 1; })(globalThis.studioDraws ??= {}, ${name});`;

  return `${code}\n((drawn, file) => { drawn[file] = ${version}; })(globalThis.studioDrawnVersions ??= {}, ${name});${code && count}`;
};

type DrawnFile = { file: string; version: number };

/**
 * Makes the update `code` of the component source `file` note in the window which `version` of its files it draws, at
 * the moment it runs there; `src/canvas/design-frames.ts` reads it.
 */
export const withDrawnVersion = (code: string, { file, version }: DrawnFile) =>
  notingDrawn(code, { file, version: `Math.max(drawn[file] ?? 0, ${version})` });

/** `withDrawnVersion` for a compiled class. It can run after a newer update that only the classes before it got, and the next frame draws the class: its own version counts, also a lower one. */
export const withClassVersion = (code: string, { file, version }: DrawnFile) =>
  notingDrawn(code, { file, version: String(version) });

const INTERPOLATION_OF_MANY = /\bi0\.(ɵɵ(?:textInterpolateV|interpolateV))\(/gu;

/**
 * Hands Angular the values of an interpolation with more than eight of them as the one list it reads.
 * Workaround: @oxc-angular/vite (0.0.46 to 0.0.48) passes them one by one, which throws in `interpolationV` of
 * @angular/core. A single argument is that list already.
 */
export const withInterpolationLists = (code: string) =>
  code.replace(INTERPOLATION_OF_MANY, '((...values) => i0.$1(values.length > 1 ? values : values[0]))(');

const UPDATE_LISTENER =
  /import\.meta\.hot\.on\("angular:component-update",\s*\(d\)\s*=>\s*\(\(d\.id === id\) && (\w+_HmrLoad)\(d\.timestamp\)\)\)/gu;

/**
 * Makes an update reach every class of a component in compiled `code`, also a mounted one whose file ran again.
 * Workaround: a file that runs under a second URL (`?import`, `?t=`) makes a second class, and Vite's client then drops
 * the listeners of the first (`ctxToListenersMap` in vite/dist/client/client.mjs).
 */
export const withUpdatesForEveryClass = (code: string) =>
  code.replace(
    UPDATE_LISTENER,
    (_listener, load: string) =>
      `((loads) => { loads.push(${load}); import.meta.hot.on("${UPDATE_EVENT}", (d) => { if (d.id === id && !globalThis.studioMountsAnew?.(id)) for (const load of loads) load(d.timestamp); }); })((globalThis.studioComponentLoads ??= {})[id] ??= [])`,
  );

const UPDATE_LOADER = /function (\S+_HmrLoad)\(t\) \{([^]*?)\bm\.default && /gu;

/** Makes each class in compiled `code` draw one body once, also when it asks for two updates that brought the same one; the server cannot tell it from a class that asks for the second only. */
export const withEachBodyOnce = (code: string) =>
  code.replace(
    UPDATE_LOADER,
    (_loader, load: string, request: string) =>
      `function ${load}(t) {${request}m.default && (${load}.body ?? 0) !== m.body && ((${load}.body = m.body), true) && `,
  );

const withBodyStamp = (body: string, stamp: number) => `${body}\nexport const body = ${stamp};`;

export const withUpdatesInSteps = (code: string) =>
  code.replace(/\bi0\.ɵɵreplaceMetadata\(/gu, '(globalThis.studioReplaceMetadata ?? i0.ɵɵreplaceMetadata)(');

/** When the compile of the class that asks started; 0 for a class that asks for an update it was told of. */
const compiledAtOf = (stamp: string | null) => Number(stamp?.split('-')[1] ?? 0);

/**
 * Lets every connected window get each component update of the Angular plugin, however late it asks, also a class that
 * was compiled before an update and loads after it. `hotUpdate`
 * replaces the plugin's `handleHotUpdate`; `middlewareOf` runs before the plugin's `@ng/component` endpoint.
 * `replacementOf` returns a check whether the class of a template or stylesheet was written anew since that call: the
 * old class then gets no update, its frames are created again with the new one. `versionOf` returns the version of the
 * files that a compile of a component source starting now reads. `isDrawn` tells whether the windows already show the
 * change of `file` in a component source: they are not told of it again.
 */
export function componentUpdatesForEveryWindow(
  hook: HotUpdate,
  replacementOf: (file: string, server: ViteDevServer) => () => boolean = () => () => false,
  versionOf: (source: string) => number = () => 0,
  isDrawn: (change: { source: string; file: string }) => boolean = () => false,
) {
  const updates = new Map<string, ComponentUpdate>();

  const record = (file: string, { event, data }: UpdateMessage) => {
    if (event !== UPDATE_EVENT || !data) return;
    const id = decodeURIComponent(data.id);
    const update = updates.get(id) ?? {
      file,
      stamp: '',
      revision: 0,
      answeredRevision: 0,
      body: '',
      version: 0,
      bodyVersion: 0,
      bodyStamp: 0,
      isUnanswered: false,
      isRedrawn: false,
      answering: Promise.resolve(),
    };
    update.file = file;
    update.stamp = String(data.timestamp);
    update.revision += 1;
    update.isUnanswered = true;
    updates.set(id, update);
  };

  const silent = {
    ws: {
      send: ({ event, data }: UpdateMessage) => {
        const update = event === UPDATE_EVENT && data ? updates.get(decodeURIComponent(data.id)) : undefined;
        if (update) update.isUnanswered = true;
      },
    },
    moduleGraph: { getModuleById: () => undefined, invalidateModule: () => undefined },
  };

  const classCompiles = (file: string) => {
    for (const [id, update] of updates) {
      if (!update.isUnanswered || !id.startsWith(`${file}@`)) continue;
      update.isUnanswered = false;
      update.isRedrawn = true;
    }
  };

  const hotUpdate: HotUpdate = (context) => {
    const ws = context.server?.ws;
    if (!ws) return hook(context);
    const send = (message: UpdateMessage, ...rest: unknown[]) => {
      record(context.file, message);
      const id = message.event === UPDATE_EVENT && message.data ? decodeURIComponent(message.data.id) : '';
      if (id && isDrawn({ source: id.slice(0, id.lastIndexOf('@')), file: context.file })) return undefined;

      return (ws.send as (...args: unknown[]) => void)(message, ...rest);
    };

    return hook(withServer(context, { ws: Object.create(ws, { send: { value: send } }) }));
  };

  /** Makes the plugin read a changed template or stylesheet again, without an update for any window. */
  const readAgain = async (file: string, server: ViteDevServer) =>
    hook(withServer({ file, modules: [], timestamp: Date.now(), server, read: async () => '' }, silent));

  const compile = async (
    server: ViteDevServer,
    {
      source,
      update,
      response,
      next,
    }: { source: string; update: ComponentUpdate; response: Response; next: () => void },
  ) => {
    const { revision, stamp, isRedrawn } = update;
    const version = versionOf(source);
    update.isRedrawn = false;
    update.isUnanswered = false;
    const { end } = response;
    const before = update.body;
    update.body = await new Promise<string>((resolve) => {
      response.end = (body) => resolve(withInterpolationLists(body ?? ''));
      next();
    });
    response.end = end;
    if (update.body !== before || isRedrawn) {
      update.bodyStamp = Number(stamp);
      update.bodyVersion = version;
    }
    update.version = version;
    update.answeredRevision = revision;
    if (update.revision === revision) return;
    // Workaround: the plugin's endpoint deletes the pending entry after its answer, also when a newer edit has set it
    // during the compile (@oxc-angular/vite 0.0.46, `pendingHmrUpdates`).
    const context = { file: update.file, modules: [], timestamp: Date.now(), server, read: async () => '' };
    await hook(withServer(context, silent));
  };

  const middlewareOf =
    (server: ViteDevServer) =>
    (request: Request, response: Response, next: () => void): void => {
      if (!request.url?.includes(COMPONENT_ENDPOINT)) return next();
      const params = new URL(request.url, 'http://localhost').searchParams;
      const id = params.get('c') ?? '';
      const update = updates.get(id);
      if (!update) return next();
      const source = id.slice(0, id.lastIndexOf('@'));
      const asked = params.get('t');
      const compiledAt = compiledAtOf(asked);
      if (compiledAt > Number(update.stamp)) return answer(response, '');
      const isReplaced = compiledAt ? () => false : replacementOf(update.file, server);
      // One compile at a time per component: an older answer must not reach a window after a newer one.
      update.answering = update.answering
        .then(() =>
          update.answeredRevision === update.revision ? undefined : compile(server, { source, update, response, next }),
        )
        .catch((error: unknown) => server.config.logger.error(String(error)))
        .then(() => {
          const isNews = !!compiledAt || Number(asked) <= update.bodyStamp;
          const isDrawn = !isNews && update.version === update.bodyVersion;
          if (isReplaced() || !update.body || isDrawn) return answer(response, '');
          const body = isNews ? withBodyStamp(update.body, update.bodyStamp) : '';
          answer(response, withDrawnVersion(body, { file: source, version: update.version }));
        });
    };

  return { hotUpdate, readAgain, classCompiles, middlewareOf: middlewareOf as (server: ViteDevServer) => Middleware };
}
