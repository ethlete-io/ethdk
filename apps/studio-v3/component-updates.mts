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
  answering: Promise<void>;
};

const withServer = (context: HmrContext, overrides: Record<string, unknown>): HmrContext => ({
  ...context,
  server: Object.create(
    context.server,
    Object.fromEntries(Object.entries(overrides).map(([key, value]) => [key, { value }])),
  ) as ViteDevServer,
});

const SILENT = {
  ws: { send: () => undefined },
  moduleGraph: { getModuleById: () => undefined, invalidateModule: () => undefined },
};

/**
 * Lets every connected window get each component update of the Angular plugin, however late it asks. `hotUpdate`
 * replaces the plugin's `handleHotUpdate`; `middlewareOf` runs before the plugin's `@ng/component` endpoint.
 */
export function componentUpdatesForEveryWindow(hook: HotUpdate) {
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
      answering: Promise.resolve(),
    };
    update.file = file;
    update.stamp = String(data.timestamp);
    update.revision += 1;
    updates.set(id, update);
  };

  const hotUpdate: HotUpdate = (context) => {
    const ws = context.server?.ws;
    if (!ws) return hook(context);
    const send = (message: UpdateMessage, ...rest: unknown[]) => {
      record(context.file, message);

      return (ws.send as (...args: unknown[]) => void)(message, ...rest);
    };

    return hook(withServer(context, { ws: Object.create(ws, { send: { value: send } }) }));
  };

  /** Makes the plugin read a changed template or stylesheet again, without an update for any window. */
  const readAgain = async (file: string, server: ViteDevServer) =>
    hook(withServer({ file, modules: [], timestamp: Date.now(), server, read: async () => '' }, SILENT));

  const compile = async (server: ViteDevServer, update: ComponentUpdate, response: Response, next: () => void) => {
    const { revision } = update;
    const { end } = response;
    update.body = await new Promise<string>((resolve) => {
      response.end = (body) => resolve(body ?? '');
      next();
    });
    response.end = end;
    update.answeredRevision = revision;
    if (update.revision === revision) return;
    // Workaround: the plugin's endpoint deletes the pending entry after its answer, also when a newer edit has set it
    // during the compile (@oxc-angular/vite 0.0.46, `pendingHmrUpdates`).
    const context = { file: update.file, modules: [], timestamp: Date.now(), server, read: async () => '' };
    await hook(withServer(context, SILENT));
  };

  const middlewareOf =
    (server: ViteDevServer) =>
    (request: Request, response: Response, next: () => void): void => {
      if (!request.url?.includes(COMPONENT_ENDPOINT)) return next();
      const params = new URL(request.url, 'http://localhost').searchParams;
      const update = updates.get(params.get('c') ?? '');
      if (!update) return next();
      const isFirstLoad = params.get('t') !== update.stamp;
      if (isFirstLoad && update.answeredRevision === update.revision) return next();
      // One compile at a time per component: an older answer must not reach a window after a newer one.
      update.answering = update.answering
        .then(() => (update.answeredRevision === update.revision ? undefined : compile(server, update, response, next)))
        .catch((error: unknown) => server.config.logger.error(String(error)))
        .then(() => {
          response.setHeader('Content-Type', 'text/javascript');
          response.setHeader('Cache-Control', 'no-cache');
          response.end(update.body);
        });
    };

  return { hotUpdate, readAgain, middlewareOf: middlewareOf as (server: ViteDevServer) => Middleware };
}
