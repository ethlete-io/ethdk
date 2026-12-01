import { AddressInfo } from 'net';
import { chromiumOf } from './browser';
import { DesignConfig } from './design-config';
import { createDesignServer as CreateDesignServer } from './serve';
import { StartHarnessServer } from './system/harness-server';
import { createDrawQueue, INSPECT_BROWSER_ARGS } from './thumb';

export type DesignServer = Awaited<ReturnType<typeof CreateDesignServer>>;
export type DrawQueue = ReturnType<typeof createDrawQueue>;

/** The design server and Chromium the resident design process keeps up between requests. */
export type WarmDraw = {
  server: (config: DesignConfig) => Promise<DesignServer>;
  queue: () => DrawQueue;
  /** The queue the render and completeness checks inspect frames on; `queue` when absent. */
  inspectQueue?: () => DrawQueue;
  perRun?: boolean;
  /** The ids the started design server refused as outside its allow list since the last call, none before it starts. */
  takeDeniedIds?: () => string[];
  /** Serves the harness app from the incremental build the process keeps up, instead of a full build per run. */
  harness?: StartHarnessServer;
};

export type Drawing = { server: DesignServer; base: string; queue: DrawQueue };

// Imported lazily: a static import closes the cycle serve -> check-system -> warm-draw, and through that
// cycle check-system can bind this module's real exports before a vi.mock of it applies.
const createDesignServer = (options: Parameters<typeof CreateDesignServer>[0]) =>
  import('./serve.js').then((serve) => serve.createDesignServer(options));

const baseOf = (server: DesignServer) => `http://localhost:${(server.httpServer?.address() as AddressInfo).port}`;

/** Runs `draw` on the warm design server and Chromium, or on a listening design server and Chromium of its own that close after it. */
export const drawingOn = async <T>(
  options: { target: string; config: DesignConfig; warm?: WarmDraw },
  draw: (drawing: Drawing) => Promise<T>,
): Promise<T> => {
  const { target, config, warm } = options;

  if (warm) {
    const server = await warm.server(config);

    return draw({ server, base: baseOf(server), queue: warm.queue() });
  }

  const server = await createDesignServer({ target, config, listen: true, port: 0 });
  const queue = createDrawQueue({ target });

  try {
    await server.listen();

    return await draw({ server, base: baseOf(server), queue });
  } finally {
    await Promise.all([queue.close(), server.close()]);
  }
};

/** Runs `load` on the warm design server, or on an unlistening design server of its own that closes after it. */
export const loadingOn = async <T>(
  options: { target: string; config: DesignConfig; warm?: WarmDraw },
  load: (server: DesignServer) => Promise<T>,
): Promise<T> => {
  const { target, config, warm } = options;

  if (warm) return load(await warm.server(config));

  const server = await createDesignServer({ target, config, listen: false });

  try {
    return await load(server);
  } finally {
    await server.close();
  }
};

/** A design server and Chromium that start on first use and stay up until `close`, shared by every phase of one run. */
export const createRunDraw = (target: string, options: { chromiumOf?: typeof chromiumOf } = {}) => {
  let server: Promise<DesignServer> | null = null;
  let listening: DesignServer | null = null;
  let queue: DrawQueue | null = null;
  let inspectQueue: DrawQueue | null = null;

  const warm: WarmDraw = {
    server: (config) =>
      (server ??= createDesignServer({ target, config, listen: true, port: 0 }).then(async (started) => {
        try {
          await started.listen();
        } catch (error) {
          await started.close();

          throw error;
        }

        listening = started;

        return started;
      })),
    queue: () => (queue ??= createDrawQueue({ target, chromiumOf: options.chromiumOf })),
    inspectQueue: () =>
      (inspectQueue ??= createDrawQueue({ target, chromiumOf: options.chromiumOf, args: INSPECT_BROWSER_ARGS })),
    perRun: true,
    takeDeniedIds: () => listening?.takeDeniedIds() ?? [],
  };

  const close = async () => {
    await Promise.all([queue?.close(), inspectQueue?.close()]);
    await (await server?.catch(() => null))?.close();
  };

  return { warm, close };
};
